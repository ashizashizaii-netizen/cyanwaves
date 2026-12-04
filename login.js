const form = document.querySelector("#login-form");
const notice = document.querySelector("#notice");
form.addEventListener("submit", (event) => {
  event.preventDefault();
  notice.textContent = "Preview only: secure sign-in is not connected. No credentials were sent or saved.";
  form.reset();
});
