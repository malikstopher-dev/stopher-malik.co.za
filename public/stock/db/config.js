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
   document.title='The Boma Café · Stock control';
   const css=document.createElement('link');css.rel='stylesheet';css.href='/stock/centre.css?v=21b';
   const ref=document.createElement('meta');ref.name='referrer';ref.content='no-referrer';
   document.head.append(ref,css);
   document.body.innerHTML="\n<section id=\"gate\">\n <div class=\"paper\">\n <div class=\"identity\"><img src=\"/stock/db/logo.png\" alt=\"The Boma Café\"><div><b>The Boma Café</b><small>SANDTON</small></div></div>\n <p class=\"kicker\">STOCK CONTROL</p><h1 id=\"title\">Sign in</h1>\n <p id=\"intro\">Use your stock account to open all three sections.</p>\n <form id=\"auth\" hidden>\n <fieldset id=\"fields\">\n <label id=\"userField\"><span id=\"userLabel\">Email or username</span><input name=\"username\" id=\"user\" autocomplete=\"username\" autocapitalize=\"none\" spellcheck=\"false\" required></label>\n <div id=\"passField\"><label id=\"passLabel\" for=\"pass\">Password</label><div class=\"password\"><input type=\"password\" autocomplete=\"current-password\" id=\"pass\" required><button id=\"show\" type=\"button\" aria-controls=\"pass\" aria-pressed=\"false\">Show</button></div></div>\n <button type=\"submit\" id=\"submit\">Sign in</button>\n </fieldset></form>\n <div role=\"status\" id=\"msg\" aria-live=\"polite\">Checking your session…</div>\n <div id=\"links\" hidden><button data-mode=\"reset\">Forgot password?</button><button data-mode=\"signup\">Sign up</button></div>\n <button id=\"legacy\" data-mode=\"legacy\" hidden>Use the existing stock page password</button>\n <button id=\"back\" data-mode=\"login\" hidden>Back to sign in</button>\n <button id=\"other\" hidden>Sign out</button>\n <div class=\"bottom\"><a href=\"/stock/staff/\">Staff register ↗</a><span>Prepared by Christopher</span></div>\n </div>\n</section>\n<div id=\"workspace\" hidden>\n <header>\n <a class=\"brand\" href=\"#dashboard\"><img src=\"/stock/db/logo.png\" alt=\"\"><b>The Boma Café</b></a>\n <nav aria-label=\"Stock sections\">\n <a href=\"#dashboard\">Dashboard</a><a href=\"#live\">Live stock</a><a href=\"#database\">Stock database</a>\n </nav>\n <div class=\"account\"><a href=\"/stock/staff/\" aria-label=\"Open staff register\">Staff register ↗</a><button id=\"role\" title=\"My account\"></button><button id=\"logout\">Sign out</button></div>\n </header>\n <dialog id=\"settings\" aria-labelledby=\"accountTitle\">\n<form method=\"dialog\"><button id=\"dismiss\">Close</button></form>\n<h2 id=\"accountTitle\">My account</h2><p id=\"accessInfo\"></p>\n<h3>Change my password</h3>\n<form id=\"own\">\n<label>Current password<input id=\"current\" type=\"password\" autocomplete=\"current-password\" required></label>\n<label>New password<input id=\"next\" type=\"password\" minlength=\"8\" autocomplete=\"new-password\" required></label>\n<button id=\"both\" type=\"button\" aria-pressed=\"false\">Show passwords</button>\n<button type=\"submit\" id=\"update\">Save new password</button>\n</form><p id=\"feedback\" role=\"status\"></p></dialog>\n<div id=\"screen\"></div>\n <section id=\"needsAccount\" hidden><h2>Stock account required</h2><p>The stock page password opens the saved reports. Use an approved account to see live database records.</p><button id=\"switch\">Sign in with an account</button></section>\n</div>\n";
   const script=document.createElement('script');script.src='/stock/centre.js?v=22a';
   script.onerror=()=>{document.getElementById('msg').textContent='Could not load stock controls. Refresh this page to retry.'};
   const show=()=>{root.style.display=''};
   css.onload=show;css.onerror=show;setTimeout(show,1800);
   document.body.append(script);
 },{once:true});
})();
