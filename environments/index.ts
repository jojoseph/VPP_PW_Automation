export interface Environment {
  /** Multi Game Launch: the behaviour proxy page, which creates players and launch URLs. */
  launcherUrl: string;
  /** Single Game Launch: the wallet page, which does the same for one game. */
  walletUrl: string;
  /** Single Game Launch: the address that the wallet puts in front of every launch URL. */
  gameBaseUrl: string;
}

const environment = (name: string): Environment => ({
  launcherUrl: `http://vpp-coredev-${name}-behaviour-proxy.inseincvirtuals.com/proxy/static/index.html`,
  walletUrl: `https://vpp-cms-${name}.inseincvirtuals.com/virgo-wallet/`,
  gameBaseUrl: `https://vpp-cms-${name}.inseincvirtuals.com/launch/igp/ogs`,
});

/** Non-secret settings only. An environment with other addresses can list them in full. */
export const environments: Record<string, Environment> = {
  qa1: environment('qa1'),
  qa2: environment('qa2'),
  dev1: environment('dev1'),
  dev2: environment('dev2'),
};
