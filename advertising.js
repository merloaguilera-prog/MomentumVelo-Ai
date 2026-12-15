(async function () {
  "use strict";
  const slot = document.querySelector("[data-sponsored-placement]");
  if (!slot) return;
  let revision = 0;
  async function refresh() {
    const current = ++revision;
    slot.hidden = true;
    slot.replaceChildren();
    try {
      const headers = {};
      if (window.Clerk?.user) {
        const token = await window.Clerk.session?.getToken();
        if (!token) return;
        headers.Authorization = `Bearer ${token}`;
      }
      const response = await fetch("/api/advertising", { headers, cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (current !== revision || data.enabled !== true || document.hidden) return;
      const campaign = data.campaign;
      const url = new URL(campaign.url);
      if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return;
      const label = document.createElement("p");
      label.textContent = "Publicidad · Patrocinado";
      const link = document.createElement("a");
      link.textContent = campaign.name;
      link.href = url.href;
      link.target = "_blank";
      link.rel = "sponsored noopener noreferrer";
      const description = document.createElement("p");
      description.textContent = campaign.text;
      slot.append(label, link, description);
      slot.hidden = false;
    } catch (_) { /* No ad on configuration, identity or network failure. */ }
  }
  try {
    if (await window.MomentumVeloAuthReady !== "managed") return;
    window.Clerk.addListener(() => { void refresh(); });
    document.addEventListener("visibilitychange", () => { void refresh(); });
    await refresh();
  } catch (_) { slot.hidden = true; }
})();
