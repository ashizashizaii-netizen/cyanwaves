// Sign-in is a preview until secure authentication is configured.
const form = document.querySelector("#login-form");
const notice = document.querySelector("#notice");
form.addEventListener("submit", (event) => {
  event.preventDefault();
  notice.textContent = "Preview only: secure sign-in is not connected. No credentials were sent or saved.";
  form.reset();
});

const signinView = document.querySelector("#signin-view");
const guestView = document.querySelector("#guest-view");
const guestForm = document.querySelector("#guest-form");
const guestNameInput = document.querySelector("#guest-name");
const guestNotice = document.querySelector("#guest-notice");
const loginCard = document.querySelector(".login-card");

function updateLoginView() {
  const guestMode = window.location.hash === "#guest";
  signinView.hidden = guestMode;
  guestView.hidden = !guestMode;
  loginCard.setAttribute("aria-labelledby", guestMode ? "guest-title" : "login-title");
  if (guestMode) guestNameInput.focus();
}
window.addEventListener("hashchange", updateLoginView);
updateLoginView();

guestForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = guestNameInput.value.trim();
  if (!name) {
    guestNotice.textContent = "Please enter your name to continue.";
    guestNameInput.focus();
    return;
  }
  try {
    sessionStorage.setItem("dreamshow.guestName", name);
  } catch {
    guestNotice.textContent = "Guest session could not be saved in this browser. Enable site storage and try again.";
    return;
  }
  window.location.assign("/home");
});
