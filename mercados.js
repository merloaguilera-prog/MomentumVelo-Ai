(function () {
  "use strict";
  const selector = document.querySelector("#market-symbol");
  const chart = document.querySelector("#market-chart");
  const status = document.querySelector("#market-status");
  const source = document.querySelector("#market-source");
  const options = Array.from(selector.options);
  const routeCore = window.MomentumMarketRoute;
  const route = routeCore.parse(window.location.href, options.map(option => option.value));
  window.addEventListener("hashchange", () => { const i=location.hash.indexOf("?"),params=new URLSearchParams(i>=0?location.hash.slice(i+1):""); if(params.has("activo")||params.has("tvwidgetsymbol"))location.reload(); });
  if(route.requested){
    document.body.classList.add("asset-view"); document.querySelector("#asset-view-tools").hidden=false;
    if(route.valid){selector.value=route.symbol;window.history.replaceState(null,"",route.href);}
    else{document.body.classList.add("asset-unavailable");document.querySelector("#asset-error").hidden=false;document.querySelector("#quote-title").textContent="Activo no disponible en esta selección";chart.hidden=true;status.textContent="Vuelve a Mercados para elegir un activo disponible.";}
  }
  const workspaceKey = window.MomentumWorkspace.STORAGE_KEY;
  let store;
  const favorites = document.querySelector("#market-favorites");
  const favoriteButton = document.querySelector("#market-favorite");
  const note = document.querySelector("#market-note");
  const workspaceStatus = document.querySelector("#workspace-status");
  const workspaceCore = window.MomentumWorkspace;
  const assets = options.map(option => ({ symbol: option.value, label: option.textContent }));
  const knownSymbols = assets.map(a => a.symbol);
  const searchFavorites = document.querySelector("#favorites-search");
  const orderFavorites = document.querySelector("#favorites-order");
  const notesOnly = document.querySelector("#favorites-notes-only");
  const transferStatus = document.querySelector("#workspace-transfer-status");
  const backupText = document.querySelector("#workspace-json");
  const importButton = document.querySelector("#workspace-import");
  let pendingBackup = null;
  let fileGeneration = 0;
  let workspace = { version: 1, favorites: [], notes: {} };
  const pendingFavorites = new Map();
  const pendingNotes = new Map();
  let storageFailed = false;
  let generation = 0;
  let timer;

  function readWorkspace() {
    if (!store) store = workspaceCore.createStore(window.localStorage, window.MomentumMarketCatalog);
    return store.read();
  }

  function storageError() {
    storageFailed = true;
    workspaceStatus.classList.add("error");
    workspaceStatus.textContent = "Este navegador no permite guardar ahora. Los cambios quedan solo durante esta visita; copia tu nota antes de salir.";
  }

  function applyPending(state) {
    // Keep only this visit's unsaved edits over the latest stored workspace.
    // Replacing the whole workspace would discard another window's changes.
    pendingFavorites.forEach((saved, symbol) => {
      if (!saved) state.favorites = state.favorites.filter(item => item !== symbol);
      else if (!state.favorites.includes(symbol)) state.favorites.push(symbol);
    });
    pendingNotes.forEach((text, symbol) => {
      if (text) state.notes[symbol] = text;
      else delete state.notes[symbol];
    });
    return state;
  }

  function saveWorkspace(change) {
    let next = workspace;
    try { next = applyPending(readWorkspace()); } catch (_) { /* Preserve this visit's state when storage is blocked. */ }
    const previous = { favorites: [...next.favorites], notes: { ...next.notes } };
    change(next);
    knownSymbols.forEach(symbol => {
      if (previous.favorites.includes(symbol) !== next.favorites.includes(symbol)) {
        pendingFavorites.set(symbol, next.favorites.includes(symbol));
      }
      if ((previous.notes[symbol] || "") !== (next.notes[symbol] || "")) {
        pendingNotes.set(symbol, next.notes[symbol] || "");
      }
    });
    workspace = next;
    try {
      if (!store) store = workspaceCore.createStore(window.localStorage, window.MomentumMarketCatalog);
      store.write(workspace);
      pendingFavorites.clear();
      pendingNotes.clear();
      storageFailed = false;
      workspaceStatus.classList.remove("error");
      workspaceStatus.textContent = "Cambios guardados en este navegador.";
    } catch (_) { storageError(); }
  }

  function renderWorkspace(loadNote) {
    const current = selector.value;
    const saved = workspace.favorites.includes(current);
    favoriteButton.textContent = saved ? "★ Quitar favorito" : "☆ Guardar favorito";
    favoriteButton.setAttribute("aria-pressed", String(saved));
    document.querySelector("#market-favorite-count").textContent = `${workspace.favorites.length} favoritos`;
    document.querySelector("#market-favorites-empty").hidden = workspace.favorites.length > 0;
    favorites.replaceChildren();
    const visible = workspaceCore.filterFavorites(workspace, assets, searchFavorites.value, notesOnly.checked, orderFavorites.value);
    document.querySelector("#favorites-results").textContent = workspace.favorites.length
      ? `${visible.length} de ${workspace.favorites.length} favoritos${visible.length ? "" : ": cambia la búsqueda o el filtro para verlos"}.`
      : "";
    visible.forEach(({ symbol }) => {
      const option = options.find(item => item.value === symbol);
      const row = document.createElement("li");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "favorite-open";
      open.textContent = option.textContent;
      open.setAttribute("aria-label", `Ver ${option.textContent}`);
      open.setAttribute("aria-pressed", String(symbol === current));
      open.addEventListener("click", () => { window.location.assign(routeCore.href(symbol)); });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "favorite-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Quitar ${option.textContent} de favoritos`);
      remove.addEventListener("click", () => {
        saveWorkspace(state => { state.favorites = state.favorites.filter(item => item !== symbol); });
        renderWorkspace(false);
      });
      row.append(open, remove);
      if ((workspace.notes[symbol] || "").trim()) {
        const badge = document.createElement("span");
        badge.className = "favorite-note-badge";
        badge.textContent = "✎ Nota";
        row.insertBefore(badge, remove);
      }
      favorites.appendChild(row);
    });
    document.querySelector("#market-note-name").textContent = options.find(item => item.value === current).textContent.split(" · ")[0];
    if (loadNote) note.value = workspace.notes[current] || "";
    const notesList = document.querySelector("#workspace-all-notes");
    const savedNotes = workspaceCore.listNotes(workspace, assets);
    notesList.replaceChildren();
    document.querySelector("#workspace-notes-empty").hidden = savedNotes.length > 0;
    savedNotes.forEach(item => {
      const row = document.createElement("li");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "favorite-open saved-note-open";
      open.setAttribute("aria-label", `Abrir nota de ${item.label}`);
      const label = document.createElement("strong");
      label.textContent = item.label;
      const preview = document.createElement("span");
      preview.textContent = item.text.slice(0, 120) + (item.text.length > 120 ? "…" : "");
      open.append(label, preview);
      open.addEventListener("click", () => { window.location.assign(routeCore.href(item.symbol, "seguimiento")); });
      row.appendChild(open);
      notesList.appendChild(row);
    });
  }

  function render() {
    if(route.requested&&!route.valid)return;
    const option = options.find(item => item.value === selector.value) || options[0];
    selector.value = option.value;
    renderWorkspace(true);
    const name = option.textContent.split(" · ")[0];
    if (route.requested) {
      document.querySelector("#asset-note-link").hidden = false;
      document.querySelector("#workspace-title").textContent = `Mi nota sobre ${name}`;
      document.querySelector("#workspace-eyebrow").textContent = "TU SEGUIMIENTO · NOTA DEL ACTIVO";
      document.querySelector("#workspace-hint").textContent = "Esta nota pertenece al activo de la ficha. Se guarda en este navegador, sin enviarse al proveedor ni sincronizarse con otros dispositivos.";
    }
    const current = ++generation;
    window.clearTimeout(timer);
    status.classList.remove("error");
    status.textContent = "Cargando el gráfico del proveedor…";
    document.querySelector("#quote-title").textContent = option.textContent;
    if(route.requested)document.title=`${name} · ${option.value} · MomentumVelo IA`;
    document.querySelector("#market-timing").textContent = option.dataset.timing === "delayed"
      ? "Cotización con retraso o de cierre, según la bolsa. El estado del mercado y la moneda aparecen en el gráfico."
      : "Datos de la fuente seleccionada · consulta el estado y el periodo del dato en el gráfico.";
    source.href = `https://www.tradingview.com/symbols/${option.value.replace(":", "-")}/`;
    source.textContent = `consulta ${name} en TradingView ↗`;

    const container = document.createElement("div");
    container.className = "tradingview-widget-container";
    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    const copyright = document.createElement("div");
    copyright.className = "tradingview-widget-copyright";
    const attribution = document.createElement("a");
    attribution.href = source.href;
    attribution.target = "_blank";
    attribution.rel = "noopener nofollow";
    attribution.textContent = `${name} por TradingView`;
    copyright.appendChild(attribution);
    container.append(widget, copyright);
    chart.replaceChildren(container);

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
    script.type = "text/javascript";
    script.async = true;
    script.textContent = JSON.stringify({
      symbols: [[name, `${option.value}|12M`]],
      chartOnly: false, width: "100%", height: "100%", autosize: true,
      locale: "es", colorTheme: "dark", isTransparent: false,
      showVolume: true, hideDateRanges: false, hideMarketStatus: false,
      hideSymbolLogo: false, scalePosition: "right", scaleMode: "Normal",
      fontFamily: "Arial, sans-serif", fontSize: "12", noTimeScale: false,
      valuesTracking: "3", changeMode: "price-and-percent", chartType: "area",
      lineWidth: 2, lineType: 0,
      dateRanges: ["1d|1", "1m|30", "6m|120", "12m|1D", "60m|1W", "all|1M"]
    });
    script.addEventListener("load", () => {
      if (current !== generation) return;
      status.textContent = "Consulta el precio, el estado del mercado y el periodo del dato en el gráfico. Si no aparece, puedes reintentar o abrir la fuente.";
    });
    script.addEventListener("error", () => {
      if (current !== generation) return;
      status.classList.add("error");
      status.textContent = "No se ha podido cargar el proveedor. Reintenta el gráfico o consulta el enlace a TradingView.";
    });
    timer = window.setTimeout(() => {
      if (current !== generation || chart.querySelector("iframe")) return;
      status.classList.add("error");
      status.textContent = "El gráfico no está disponible. Reintenta o abre la fuente; no hay una cotización confirmada aquí.";
    }, 12000);
    container.appendChild(script);
  }

  selector.addEventListener("change",()=>window.location.assign(routeCore.href(selector.value)));
  document.querySelector("#market-retry").addEventListener("click", render);
  favoriteButton.addEventListener("click", () => {
    saveWorkspace(state => {
      state.favorites = state.favorites.includes(selector.value)
        ? state.favorites.filter(symbol => symbol !== selector.value)
        : [...state.favorites, selector.value];
    });
    renderWorkspace(false);
  });
  note.addEventListener("input", () => {
    saveWorkspace(state => {
      if (note.value) state.notes[selector.value] = note.value.slice(0, 2000);
      else delete state.notes[selector.value];
    });
    renderWorkspace(false);
  });
  [searchFavorites, orderFavorites, notesOnly].forEach(control => {
    control.addEventListener(control === searchFavorites ? "input" : "change", () => renderWorkspace(false));
  });
  function resetPreview() {
    pendingBackup = null;
    importButton.hidden = true;
    transferStatus.classList.remove("error");
    transferStatus.textContent = "Pulsa Revisar copia antes de importar. Tus datos actuales se conservan.";
  }
  backupText.addEventListener("input", () => { fileGeneration++; resetPreview(); });
  document.querySelector("#workspace-file").addEventListener("change", async event => {
    const token = ++fileGeneration;
    resetPreview();
    backupText.value = "";
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > workspaceCore.MAX_BYTES) throw new Error("La copia supera el límite de 256 KB.");
      const text = await file.text();
      if (token !== fileGeneration) return;
      backupText.value = text;
      transferStatus.textContent = "Copia cargada. Pulsa Revisar copia; todavía no se ha importado nada.";
    } catch (error) {
      if (token !== fileGeneration) return;
      transferStatus.classList.add("error");
      transferStatus.textContent = error.message || "No se pudo leer la copia.";
    }
  });
  document.querySelector("#workspace-preview").addEventListener("click", () => {
    resetPreview();
    try {
      pendingBackup = workspaceCore.parseBackup(backupText.value, knownSymbols);
      const preview = workspaceCore.mergeBackup(workspace, pendingBackup);
      transferStatus.textContent = `Se añadirían ${preview.addedFavorites} favoritos y ${preview.addedNotes} notas. ${preview.conflicts} notas distintas conservarán la versión que ya tienes. No se borra ningún dato.`;
      importButton.hidden = false;
    } catch (error) {
      transferStatus.classList.add("error");
      transferStatus.textContent = error.message;
    }
  });
  importButton.addEventListener("click", () => {
    if (!pendingBackup) return;
    let result;
    saveWorkspace(state => {
      result = workspaceCore.mergeBackup(state, pendingBackup);
      state.favorites = result.state.favorites;
      state.notes = result.state.notes;
    });
    renderWorkspace(true);
    pendingBackup = null;
    importButton.hidden = true;
    transferStatus.textContent = `Añadidos ${result.addedFavorites} favoritos y ${result.addedNotes} notas. ${result.conflicts} notas distintas se han conservado sin sobrescribir.${storageFailed ? " El navegador no ha podido guardarlos; descarga una copia antes de salir." : ""}`;
  });
  document.querySelector("#workspace-export").addEventListener("click", () => {
    try {
      const body = workspaceCore.serializeBackup(workspace, knownSymbols);
      const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `momentumvelo-favoritos-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      transferStatus.classList.remove("error");
      transferStatus.textContent = "Copia preparada para descargar. Comprueba que el archivo se ha guardado en tu dispositivo.";
    } catch (_) {
      transferStatus.classList.add("error");
      transferStatus.textContent = "No se pudo preparar la descarga. Tus favoritos y notas siguen en esta página.";
    }
  });
  window.addEventListener("storage", event => {
    if (event.key !== workspaceKey && event.key !== null) return;
    const cleared = event.key === null || event.newValue === null;
    if (cleared) {
      // Respect an explicit data wipe in another window; never restore drafts.
      pendingFavorites.clear();
      pendingNotes.clear();
      workspace = { version: 1, favorites: [], notes: {} };
      renderWorkspace(true);
    }
    try {
      workspace = applyPending(readWorkspace());
      renderWorkspace(true);
      if (pendingFavorites.size || pendingNotes.size) storageError();
      else {
        storageFailed = false;
        workspaceStatus.classList.remove("error");
        workspaceStatus.textContent = cleared ? "Los datos guardados se han borrado en otra ventana."
          : "Cambios actualizados desde otra ventana.";
      }
    } catch (_) { storageError(); }
  });
  try { workspace = readWorkspace(); } catch (_) { storageError(); }
  render();
})();
