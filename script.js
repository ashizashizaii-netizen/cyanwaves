const form=document.querySelector('#login-form');const notice=document.querySelector('#notice');const toggle=document.querySelector('#toggle-password');const password=document.querySelector('#password');toggle.addEventListener('click',()=>{const visible=password.type==='text';password.type=visible?'password':'text';toggle.textContent=visible?'Show':'Hide';toggle.setAttribute('aria-label',visible?'Show password':'Hide password')});form.addEventListener('submit',event=>{event.preventDefault();notice.textContent='Demo only: secure login is not connected yet. No credentials were sent or saved.';password.value='';});
// Google Identity Services client-side sign-in. A protected server session is not yet implemented.
const googleClientId='377667314119-fr45pea8kas28kjqf3cpha9si1uth86g.apps.googleusercontent.com';
const googleContainer=document.querySelector('#google-signin');
const profile=document.querySelector('#profile');
const profileName=document.querySelector('#profile-name');
function handleGoogleCredential(response){
  if(!response || !response.credential){notice.textContent='Google sign-in did not return a credential.';return;}
  // Do not decode an unverified token to grant access. Backend verification is required.
  notice.textContent='Google sign-in responded. Secure account access is pending server-side token verification.';
  profile.hidden=false;
  profileName.textContent='Google credential received; account access is not yet enabled.';
}
function initGoogleSignIn(){
  if(!window.google?.accounts?.id){notice.textContent='Google sign-in could not load. Refresh the page or check browser restrictions.';return;}
  google.accounts.id.initialize({client_id:googleClientId,callback:handleGoogleCredential,auto_select:false});
  google.accounts.id.renderButton(googleContainer,{theme:'outline',size:'large',width:320,text:'signin_with'});
}
window.addEventListener('load',initGoogleSignIn);
document.querySelector('#signout').addEventListener('click',()=>{window.google?.accounts?.id?.disableAutoSelect();profile.hidden=true;notice.textContent='Google sign-in preview cleared.';});
