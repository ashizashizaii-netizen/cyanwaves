const menuButton=document.querySelector('#menu-toggle');const nav=document.querySelector('#nav');if(menuButton&&nav){menuButton.addEventListener('click',()=>{const open=nav.classList.toggle('open');menuButton.setAttribute('aria-expanded',String(open));menuButton.setAttribute('aria-label',open?'Close navigation':'Open navigation')});nav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{nav.classList.remove('open');menuButton.setAttribute('aria-expanded','false')}));}
document.querySelectorAll('a[href="#connect"]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();const message=link.getAttribute('href')==='#login'?'Login is being prepared. Secure account sign-in is not connected yet.':'YouTube connection is coming soon after secure Google OAuth setup.';let note=document.querySelector('#site-notice');if(!note){note=document.createElement('div');note.id='site-notice';note.setAttribute('role','status');note.className='site-notice';document.body.appendChild(note)}note.textContent=message;note.classList.add('visible');window.setTimeout(()=>note.classList.remove('visible'),4500)}));

// A guest name is display-only; it is not proof of an authenticated account.
try {
  const guestName = sessionStorage.getItem("dreamshow.guestName");
  if (guestName) {
    const heroEyebrow = document.querySelector(".hero-copy .eyebrow");
    if (heroEyebrow) heroEyebrow.textContent = "GUEST WORKSPACE · " + guestName;
  }
} catch {
  // Public homepage remains accessible when session storage is unavailable.
}
