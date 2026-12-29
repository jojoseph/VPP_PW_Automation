export interface Environment {
  /** Behaviour proxy page, which creates players and launch URLs. */
  launcherUrl: string;
}

/** Non-secret settings only. */
export const environments: Record<string, Environment> = {
  qa1: {
    launcherUrl:
      'http://vpp-coredev-qa1-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html',
  },
  qa2: {
    launcherUrl:
      'http://vpp-coredev-qa2-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html',
  },
  dev1: {
    launcherUrl:
      'http://vpp-coredev-dev1-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html',
  },
  dev2: {
    launcherUrl:
      'http://vpp-coredev-dev2-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html',
  },
};
