// The anon key is meant to be public: the database only answers people who sign in
// and are on the user_roles list (row level security on every table).
window.BOMA_DB = {url: "https://ldgqgwbwcxcbacuthurw.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxkZ3Fnd2J3Y3hjYmFjdXRodXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0MzQ3MjcsImV4cCI6MjExMTAxMDcyN30.pnW0V99lWzelpkTb765c4y51HdWK4k6p3QDWT2ArOqI"};

/* Add the planning dashboard only to the signed-in Live stock menu. */
(function () {
  if (!/^\/stock(?:\/(?:index\.html)?)?$/.test(location.pathname)) return;
  function addDashboardLink() {
    const nav = document.querySelector('#app #menu');
    const overview = nav && nav.querySelector('a[data-v="overview"]');
    if (!overview || nav.querySelector('a[href="/stock/dashboard/"]')) return;
    const link = document.createElement('a');
    link.href = '/stock/dashboard/';
    link.textContent = 'Dashboard';
    overview.after(link);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addDashboardLink, {once:true});
  } else addDashboardLink();
})();
