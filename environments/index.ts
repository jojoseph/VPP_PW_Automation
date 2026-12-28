export interface Environment {
  /** Behaviour proxy page, which creates players and launch URLs. */
  launcherUrl: string;
}

/** Non-secret settings only. */
export const environments: Record<string, Environment> = {
  qa: {
    launcherUrl:
      'http://vpp-coredev-qa2-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html',
  },
};
