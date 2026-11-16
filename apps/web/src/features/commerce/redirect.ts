/** Sends the browser to the payment gateway (full navigation; isolated so tests can mock it). */
export function goToGateway(url: string) {
  window.location.assign(url);
}
