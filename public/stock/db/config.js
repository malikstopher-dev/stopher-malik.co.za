// The anon key is meant to be public: the database only answers people who sign in
// and are on the user_roles list (row level security on every table).
window.BOMA_DB = {url: "https://ldgqgwbwcxcbacuthurw.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxkZ3Fnd2J3Y3hjYmFjdXRodXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0MzQ3MjcsImV4cCI6MjExMTAxMDcyN30.pnW0V99lWzelpkTb765c4y51HdWK4k6p3QDWT2ArOqI"};


(() => {
 const path=location.pathname;
 if(!/^\/stock(?:\/(?:index\.html)?)?$/.test(path)&&!/^\/stock\/dashboard(?:\/(?:index\.html)?)?$/.test(path))return;
 const config=window.BOMA_DB;
 const root=document.documentElement;
 // The workspace, rather than the old page, starts the Supabase session.
 window.BOMA_DB={};
 try{localStorage.removeItem('boma_stock_pw')}catch{}
 root.style.display='none';
 if(path.includes('/dashboard')){
   const anchor=location.hash||'#dashboard';
   if(location.hash)history.replaceState(null,'',path);
   location.replace('/stock/'+anchor);return;
 }
 document.addEventListener('DOMContentLoaded',()=>{
   window.BOMA_DB=config;
   document.querySelectorAll('style,link[rel="stylesheet"]').forEach(s=>s.remove());
   document.title='The Boma Cafe · Stock';
   const css=document.createElement('link');css.rel='stylesheet';css.href='/stock/centre.css?v=22b';
   const fonts=document.createElement('link');fonts.rel='stylesheet';fonts.href='https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800&family=Inter:wght@400;500;600&display=swap';
   const ref=document.createElement('meta');ref.name='referrer';ref.content='no-referrer';
   document.head.append(ref,fonts,css);
   document.body.innerHTML=`
<section id="gate"><div class="paper">
 <img src="/stock/db/logo.png" alt="The Boma Cafe">
 <h1 id="title">Boma stock</h1>
 <p id="intro">One sign in for everything on this page.</p>
 <form id="auth" hidden>
 <fieldset id="fields">
 <label id="userField"><span id="userLabel">Email or username</span><input name="username" id="user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
 <div id="passField"><label id="passLabel" for="pass">Password</label><div class="password"><input type="password" autocomplete="current-password" id="pass" required><button id="show" type="button" aria-controls="pass" aria-pressed="false">Show</button></div></div>
 <button type="submit" id="submit">Sign in</button>
 </fieldset></form>
 <div role="status" id="msg" aria-live="polite">Checking your session…</div>
 <div id="links" hidden><button data-mode="reset">Forgot password?</button><button data-mode="signup">Sign up</button></div>
 <button id="legacy" data-mode="legacy" hidden>Use the existing stock page password</button>
 <button id="back" data-mode="login" hidden>Back to sign in</button>
 <button id="other" hidden>Sign out</button>
 <div class="bottom">Prepared by Christopher</div>
 </div>
</section>
<div id="workspace" hidden>
 <div class="sitebar"><div class="in">
 <a class="brand" href="#live"><img src="/stock/db/logo.png" alt=""><span>The Boma Cafe</span></a>
 <nav aria-label="Boma sections"><a href="#live">Live stock</a><a href="#dashboard">Dashboard</a><a href="#database">Stock database</a><a href="#staff">Staff register</a></nav>
 <div class="who"><button id="role" title="My account"></button><button id="logout">Sign out</button></div>
 </div></div>
 <dialog id="settings" aria-labelledby="accountTitle">
<form method="dialog"><button id="dismiss">Close</button></form>
<h2 id="accountTitle">My account</h2><p id="accessInfo"></p>
<h3>Change my password</h3>
<form id="own">
<label>Current password<input id="current" type="password" autocomplete="current-password" required></label>
<label>New password<input id="next" type="password" minlength="8" autocomplete="new-password" required></label>
<button id="both" type="button" aria-pressed="false">Show passwords</button>
<button type="submit" id="update">Save new password</button>
</form><p id="feedback" role="status"></p></dialog>
<div id="screen"></div>
 <section id="needsAccount" hidden><h2>Stock account required</h2><p>The stock page password opens the saved reports. Use an approved account to see live database records.</p><button id="switch">Sign in with an account</button></section>
</div>
`;
   const script=document.createElement('script');script.src='/stock/centre.js?v=22c';
   script.onerror=()=>{document.getElementById('msg').textContent='Could not load stock controls. Refresh this page to retry.'};
   const show=()=>{root.style.display=''};
   css.onload=show;css.onerror=show;setTimeout(show,1800);
   document.body.append(script);
 },{once:true});
})();
