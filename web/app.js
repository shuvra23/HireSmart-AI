const jobs = [
  { title: 'Product Data Analyst', company: 'Northstar Labs', location: 'Dhaka', type: 'Full-time', salary: '৳55k–75k', score: 92, logo: 'N', tone: 'logo-north' },
  { title: 'Junior Business Analyst', company: 'Bloom Digital', location: 'Dhaka · Hybrid', type: 'Full-time', salary: '৳45k–60k', score: 86, logo: 'b', tone: 'logo-bloom' },
  { title: 'Data Associate', company: 'Vertex Systems', location: 'Remote', type: 'Full-time', salary: '৳40k–55k', score: 81, logo: 'V', tone: 'logo-vertex' },
];

const featuredJobs = document.querySelector('#featured-jobs');
featuredJobs.innerHTML = jobs.map((job) => `
  <div class="job-row">
    <div class="company-logo ${job.tone}">${job.logo}</div>
    <div class="job-info"><strong>${job.title}</strong><p>${job.company} · ${job.location}</p><div class="job-meta"><span>${job.type}</span><i></i><span>${job.salary}</span></div></div>
    <div class="job-fit"><strong>${job.score}%</strong><span>match</span></div>
  </div>`).join('');

const pageLabels = { overview: 'Overview', jobs: 'Explore jobs', match: 'CV match studio', applications: 'Applications', roadmap: 'Skill roadmap', profile: 'My profile' };
let toastTimer;
function notify(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

document.querySelectorAll('[data-view]').forEach((button) => {
  button.addEventListener('click', () => {
    const view = button.dataset.view;
    document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === view));
    document.querySelector('#page-label').textContent = pageLabels[view] || 'Overview';
    if (view !== 'overview') notify(`${pageLabels[view] || 'This section'} is coming in the next product slice.`);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

document.querySelector('.profile-button').addEventListener('click', () => notify('Profile settings are coming in the next product slice.'));
document.querySelector('.notification').addEventListener('click', () => notify('You’re all caught up.'));
document.querySelector('.icon-button[aria-label="Help"]').addEventListener('click', () => notify('Need help? Candidate support is coming soon.'));
