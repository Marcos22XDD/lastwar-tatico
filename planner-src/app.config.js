// Config dinâmica: baseUrl da web muda por host (GitHub Pages usa
// /planner-do-casal; a Edge Function planner-app usa o caminho dela).
// PLANNER_BASE_URL é definido só no build de cada host.
const base = require('./app.json');

module.exports = () => {
  const expo = { ...base.expo };
  if (process.env.PLANNER_WEB_OUTPUT) {
    expo.web = { ...expo.web, output: process.env.PLANNER_WEB_OUTPUT };
  }
  if (process.env.PLANNER_BASE_URL) {
    expo.experiments = { ...expo.experiments, baseUrl: process.env.PLANNER_BASE_URL };
  }
  return { expo };
};
