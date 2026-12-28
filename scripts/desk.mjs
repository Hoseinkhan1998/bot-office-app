// `window.desk` for the check scripts: the engine, seen from the first project of the office. Its people and lines stand
// in the state itself, and calls about a person or a line go to that project. A check about several projects names
// them and uses `window.engine`. A version from before every project had an office of its own is passed on as it is.
const install = () => {
  if (window.desk || !window.engine) return;
  const { engine } = window, own = Object.keys(engine).includes('takeTeam');
  const homeOf = (state, chat) => state.conversations.find((one) => one.id === chat)?.projectId ?? state.projects[0]?.id ?? 'none';
  const home = async (chat) => homeOf(await engine.state(), chat);
  window.desk = !own ? engine : {
    ...engine,
    state: async () => { const state = await engine.state(); return { ...state, ...state.teams[homeOf(state)] }; },
    saveEmployee: async ({ projects: _p, projectId: _i, ...input }) => engine.saveEmployee(await home(), input),
    removeEmployee: async (id) => engine.removeEmployee({ projectId: await home(), id }),
    stopEmployee: async (id, chat) => engine.stopEmployee({ projectId: await home(chat), id }, ...(chat ? [chat] : [])),
    setRoutes: async (routes) => engine.setRoutes(await home(), routes),
    setCards: async (cards) => engine.setCards(await home(), cards),
    forgetSite: async (site) => engine.forgetSite(await home(), site),
    // a further project gets the same team
    addProject: async () => {
      const none = !(await engine.state()).projects.length, added = await engine.addProject();
      // the window did not hear of it, so its browser is told as the window would do
      if (none && added?.project) await window.browser?.front(added.project.id);
      return !added ? null : added.project ?? engine.settleProject(added.asks.folder, { from: await home(), alone: false, free: true });
    },
  };
};

export async function desk(page) {
  await page.addInitScript(install);
  await page.evaluate(install);
}
