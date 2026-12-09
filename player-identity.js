(() => {
  const cleanName = value => String(value ?? "").normalize("NFC").replace(/\s+/gu, " ").trim();
  function guestName() {
    return cleanName(localStorage.getItem("dreamGamesPlayerName") || sessionStorage.getItem("dreamshow.guestName"));
  }
  async function current() {
    const response = await fetch("/api/player", {cache: "no-store"});
    if (!response.ok) throw new Error("Could not verify player identity. Try again.");
    const {player} = await response.json();
    return player || {accountId: null, name: guestName()};
  }
  window.dreamPlayer = {cleanName, guestName, current};
})();
