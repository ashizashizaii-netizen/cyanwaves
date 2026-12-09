function gatherIce(peer) {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timeout);
      peer.removeEventListener("icegatheringstatechange", changed);
      resolve();
    };
    const changed = () => {if (peer.iceGatheringState === "complete") finish();};
    const timeout = setTimeout(finish, 5000);
    peer.addEventListener("icegatheringstatechange",changed);
  });
}

export class VoiceRoom {
  constructor(room,api,audio,events) {
    this.room = room;
    this.api = api;
    this.audio = audio;
    this.events = events;
    this.connection = crypto.randomUUID();
    this.peers = new Map();
    this.after = 0;
    this.errors = 0;
    this.closed = false;
  }

  request(op,data,keepalive) {
    return this.api(op,{room:this.room,connection:this.connection,...data},keepalive);
  }

  async join() {
    if (!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Voice requires a secure browser with microphone support.");
    }
    const data = await this.request("voice-join");
    this.joined = true;
    if (this.closed) {this.close();return;}
    this.iceServers = data.iceServers;
    this.events.status(data.relay ? "Voice room" : "Voice room · direct connection");
    this.poll();
  }

  async toggleMic() {
    if (!this.stream) {
      const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if (this.closed) {stream.getTracks().forEach(track=>track.stop());return true;}
      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      await Promise.all([...this.peers.values()].map(({sender}) => sender.replaceTrack(track)));
      return false;
    }
    const track = this.stream.getAudioTracks()[0];
    track.enabled = !track.enabled;
    return !track.enabled;
  }

  peer(id) {
    if (this.peers.has(id)) return this.peers.get(id);
    const pc = new RTCPeerConnection({iceServers:this.iceServers});
    const sender = pc.addTransceiver("audio",{direction:"sendrecv"}).sender;
    const track = this.stream?.getAudioTracks()[0];
    if (track) sender.replaceTrack(track).catch(() => this.events.status("Microphone unavailable"));
    const media = document.createElement("audio");
    media.autoplay = true;
    const play = document.createElement("button");
    play.textContent = "Enable audio";
    play.hidden = true;
    play.onclick = () => media.play().then(() => {play.hidden = true;}).catch(() => {});
    this.audio.append(media,play);
    pc.ontrack = event => {
      media.srcObject = new MediaStream([event.track]);
      media.play().catch(() => {play.hidden = false;});
    };
    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === "connected") this.events.status("Voice room");
      if (pc.connectionState === "failed") {
        this.events.status("Reconnecting voice…");
        if (id > this.connection) this.drop(id);
      }
    };
    const peer = {pc,sender,media,play,started:false};
    this.peers.set(id,peer);
    return peer;
  }

  async signal(id,pc) {
    await gatherIce(pc);
    if (!this.closed && pc.localDescription) await this.request("voice-signal",{target:id,signal:pc.localDescription.toJSON()});
  }

  drop(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.pc.close();
    peer.media.remove();
    peer.play.remove();
    this.peers.delete(id);
  }

  async poll() {
    if (this.closed) return;
    try {
      const {people,signals} = await this.request("voice-poll",{after:this.after});
      if (this.closed) return;
      this.errors = 0;
      this.events.people(people.map(person => person.name));
      const online = new Set(people.map(person => person.connection));
      for (const id of this.peers.keys()) if (!online.has(id)) this.drop(id);
      for (const entry of signals) {
        this.after = entry.id;
        if (!online.has(entry.source)) continue;
        try {
          const description = JSON.parse(entry.payload);
          if (description.type === "offer" && entry.source < this.connection) this.drop(entry.source);
          const {pc} = this.peer(entry.source);
          await pc.setRemoteDescription(description);
          if (description.type === "offer") {
            if (this.closed) return;
            await pc.setLocalDescription(await pc.createAnswer());
            this.signal(entry.source,pc).catch(() => this.events.status("Voice connection interrupted"));
          }
        } catch {this.events.status("Voice connection interrupted");}
      }
      for (const id of online) {
        if (id <= this.connection) continue;
        const peer = this.peer(id);
        if (peer.started) continue;
        peer.started = true;
        const {pc} = peer;
        pc.createOffer().then(offer => pc.setLocalDescription(offer)).then(() => this.signal(id,pc)).catch(() => {
          this.drop(id);
          if (!this.closed) this.events.status("Reconnecting voice…");
        });
      }
    } catch(error) {
      if (this.closed) return;
      if (++this.errors >= 4 || [401,403,404,409].includes(error.status)) {this.events.end(error);return;}
      this.events.status("Reconnecting voice…");
    }
    if (!this.closed) this.timer = setTimeout(() => this.poll(),2000);
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    for (const id of this.peers.keys()) this.drop(id);
    this.stream?.getTracks().forEach(track => track.stop());
    if (this.joined) {
      this.joined = false;
      this.request("voice-leave",{},true).catch(() => {});
    }
  }
}
