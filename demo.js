/* Fictional records for the demonstration mode. Stored in a separate database and labelled everywhere. */
window.demoData = async function () {
  'use strict';
  const C = window.Core, d = new Date(); d.setDate(d.getDate() + 14); const soon = C.isoLocal(d);
  const all = (t, x) => ({ term: t, checks: Object.fromEntries(C.term(t).any.concat(C.term(t).all).map(c => [c[0], true])), ...x });
  const L = [
    { title: 'Robot corner at the city science fair', date: '2026-09-19', type: 'event', location: 'Example City Hall', description: 'Visitors drove our practice robot and asked how the intake works. We ran a short explanation every half hour.', result: 'Three visitors asked how to join a robotics team.', people: 140, basis: 'organiser', members: 8, hours: 5, partners: 'Example City Library', links: ['https://example.org/fair-attendance-letter'], claims: [all('reached')], pic: 'Practice robot demo' },
    { title: 'Saturday LEGO robotics club, session 1', series: 'Saturday robotics club', date: '2026-10-03', type: 'workshop', location: 'Example School 12', description: 'Building and driving a first LEGO robot in pairs.', people: 18, basis: 'counted', members: 4, hours: 2, partners: 'Example School 12', links: ['https://example.org/sign-in-1'], claims: [all('reached')] },
    { title: 'Saturday LEGO robotics club, session 2', series: 'Saturday robotics club', date: '2026-10-17', type: 'workshop', location: 'Example School 12', description: 'Color sensors and line following.', people: 21, basis: 'counted', members: 4, hours: 2, partners: 'Example School 12', links: ['https://example.org/sign-in-2'], claims: [all('reached')], pic: 'Line following practice' },
    { title: 'Saturday LEGO robotics club, session 3', series: 'Saturday robotics club', date: '2026-11-07', type: 'workshop', location: 'Example School 12', description: 'Mini competition with a shared practice mat.', result: 'The school asked us to continue the club in spring.', people: 24, basis: 'counted', members: 5, hours: 3, partners: 'Example School 12', claims: [all('reached')] },
    { title: 'Weekly mentoring calls with a rookie team', date: '2026-10-05', endDate: '2026-12-14', type: 'support', location: 'Online', description: 'Weekly video calls about wiring, code structure and the engineering portfolio.', result: 'The rookie team finished its first autonomous program.', people: 7, basis: 'counted', members: 2, hours: 10, links: ['https://example.org/mentoring-letter'], claims: [all('mentored', { teams: ['Example Rookies'] })] },
    { title: 'Battery care guide for FTC teams', date: '2026-11-15', type: 'online', location: 'Online', description: 'A two-page guide on charging, labelling and storing robot batteries.', members: 3, hours: 6, links: ['https://example.org/battery-guide'], claims: [all('published')] },
    { title: 'Practice match day', date: '2026-12-05', type: 'event', location: 'Example School 12 gym', description: 'Six teams played practice matches on our field.', people: 60, basis: 'estimate', members: 10, hours: 6, partners: 'Example School 12; Example Parents Group', claims: [{ term: 'hosted', checks: { plan: true, run: true } }] },
    { title: 'Winter STEM open day', date: soon, type: 'demo', location: 'Example City Library', description: 'Planned robot demonstration and driver station.', members: 6, claims: [] }
  ];
  const acts = [], files = [];
  for (const r of L) {
    const v = C.validate(r).value; v.id = C.uid(); v.createdAt = v.updatedAt = Date.now(); v.files = [];
    if (r.pic) {
      const c = document.createElement('canvas'); c.width = 960; c.height = 600; const g = c.getContext('2d');
      g.fillStyle = '#f4b3c2'; g.fillRect(0, 0, 960, 600); g.fillStyle = '#ffd84d'; g.fillRect(0, 430, 960, 170);
      g.fillStyle = '#20308f'; g.fillRect(330, 290, 300, 130); g.fillRect(450, 170, 40, 130); g.fillRect(450, 170, 170, 36); g.fillStyle = '#181b2e'; for (const x of [385, 480, 575]) { g.beginPath(); g.arc(x, 430, 42, 0, 7); g.fill(); }
      g.font = '600 34px sans-serif'; g.textAlign = 'center'; g.fillText('Fictional demo picture', 480, 550);
      const b = await new Promise(k => c.toBlob(k, 'image/jpeg', .85)), id = C.uid();
      files.push({ id, data: await b.arrayBuffer() }); v.files.push({ id, name: 'demo-picture.jpg', kind: 'photo', mime: 'image/jpeg', size: b.size, w: 960, h: 600, caption: r.pic + ' (fictional)', ok: true });
    }
    acts.push(v);
  }
  return { acts, files, team: { name: 'Example Robotics (fictional)', number: '', season: '2026-2027' } };
};
