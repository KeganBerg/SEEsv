/* ZIP Code Filler: fills missing US ZIP codes in a CSV, entirely in the browser.
 * Data: data/zips.json, built by scripts/build_zip_data.py from the `zipcodes` package.
 * Optional street-exact lookup: US Census Geocoder via JSONP (no server needed). */
(() => {
  "use strict";

  // ---------- CSV ----------
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let row = [], field = "", i = 0, q = false;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { q = true; i++; continue; }
      if (c === ",") { row.push(field); field = ""; i++; continue; }
      if (c === "\r" || c === "\n") {
        row.push(field); rows.push(row); row = []; field = "";
        if (c === "\r" && text[i + 1] === "\n") i++;
        i++; continue;
      }
      field += c; i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => !(r.length === 1 && r[0].trim() === ""));
  }

  function toCSV(rows) {
    return rows.map(r => r.map(v => {
      v = v == null ? "" : String(v);
      return /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(",")).join("\r\n") + "\r\n";
  }

  // ---------- Normalizing ----------
  const STATES = {
    ALABAMA:"AL",ALASKA:"AK",ARIZONA:"AZ",ARKANSAS:"AR",CALIFORNIA:"CA",COLORADO:"CO",CONNECTICUT:"CT",
    DELAWARE:"DE","DISTRICT OF COLUMBIA":"DC","WASHINGTON DC":"DC",FLORIDA:"FL",GEORGIA:"GA",HAWAII:"HI",
    IDAHO:"ID",ILLINOIS:"IL",INDIANA:"IN",IOWA:"IA",KANSAS:"KS",KENTUCKY:"KY",LOUISIANA:"LA",MAINE:"ME",
    MARYLAND:"MD",MASSACHUSETTS:"MA",MICHIGAN:"MI",MINNESOTA:"MN",MISSISSIPPI:"MS",MISSOURI:"MO",MONTANA:"MT",
    NEBRASKA:"NE",NEVADA:"NV","NEW HAMPSHIRE":"NH","NEW JERSEY":"NJ","NEW MEXICO":"NM","NEW YORK":"NY",
    "NORTH CAROLINA":"NC","NORTH DAKOTA":"ND",OHIO:"OH",OKLAHOMA:"OK",OREGON:"OR",PENNSYLVANIA:"PA",
    "RHODE ISLAND":"RI","SOUTH CAROLINA":"SC","SOUTH DAKOTA":"SD",TENNESSEE:"TN",TEXAS:"TX",UTAH:"UT",
    VERMONT:"VT",VIRGINIA:"VA",WASHINGTON:"WA","WEST VIRGINIA":"WV",WISCONSIN:"WI",WYOMING:"WY",
    "PUERTO RICO":"PR",GUAM:"GU","VIRGIN ISLANDS":"VI","US VIRGIN ISLANDS":"VI","AMERICAN SAMOA":"AS",
    "NORTHERN MARIANA ISLANDS":"MP",
    // common abbreviations
    MASS:"MA",CALIF:"CA",CONN:"CT",PENN:"PA",PENNA:"PA",FLA:"FL",ILL:"IL",MICH:"MI",MINN:"MN",WASH:"WA",
    WISC:"WI",WIS:"WI",TENN:"TN",TEX:"TX",ARIZ:"AZ",COLO:"CO",OKLA:"OK",ORE:"OR",NEB:"NE",NEV:"NV",
  };
  function normState(s) {
    const t = String(s || "").toUpperCase().replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();
    if (!t) return "";
    if (t.length === 2) return t;
    const compact = t.replace(/ /g, "");
    if (compact.length === 2) return compact; // "M A", "M.A."
    return STATES[t] || "";
  }
  // Must match norm_city in scripts/build_zip_data.py
  function normCity(s) {
    let t = String(s || "").toUpperCase().replace(/&/g, " AND ");
    t = t.replace(/[.'`’]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
    return t.replace(/^SAINT /, "ST ").replace(/^FORT /, "FT ").replace(/^MOUNT /, "MT ");
  }
  function cityVariants(c) {
    const out = [c];
    const add = v => { v = v.trim(); if (v && !out.includes(v)) out.push(v); };
    add(c.replace(/ (CITY|TOWN|TOWNSHIP|TWP|VILLAGE|BORO|BOROUGH)$/, ""));
    add(c.replace(/^(CITY|TOWN|VILLAGE|BOROUGH) OF /, ""));
    add(c.replace(/^NORTH /, "N ").replace(/^SOUTH /, "S ").replace(/^EAST /, "E ").replace(/^WEST /, "W "));
    add(c.replace(/^N /, "NORTH ").replace(/^S /, "SOUTH ").replace(/^E /, "EAST ").replace(/^W /, "WEST "));
    return out;
  }

  // ---------- ZIP data ----------
  let ZIPDATA = null;      // {STATE: {CITY: "std|other"}}
  let ZIP_STATE = null;    // zip -> state
  let loading = null;
  function loadData() {
    if (!loading) loading = fetchData().catch(e => { loading = null; throw e; });
    return loading;
  }
  async function fetchData() {
    const res = await fetch("data/zips.json");
    if (!res.ok) throw new Error("Could not load the ZIP list (HTTP " + res.status + ")");
    const json = await res.json();
    ZIPDATA = json.s;
    ZIP_STATE = new Map();
    for (const st in ZIPDATA) for (const city in ZIPDATA[st]) {
      for (const z of ZIPDATA[st][city].split(/[ |]/)) if (z) ZIP_STATE.set(z, st);
    }
    $("data-version").textContent = "ZIP list: " + ZIP_STATE.size.toLocaleString() +
      " ZIP codes from the zipcodes package v" + json.v + ".";
  }
  function lookupCity(state, city) {
    const cities = ZIPDATA[state];
    if (!cities) return null;
    for (const v of cityVariants(normCity(city))) {
      const hit = cities[v];
      if (hit) {
        const [std, other = ""] = hit.split("|");
        return { std: std ? std.split(" ") : [], other: other ? other.split(" ") : [] };
      }
    }
    return null;
  }

  // ---------- State ----------
  let header = [], rows = [], results = [], fileName = "zips.csv";
  let filter = "all";
  const $ = id => document.getElementById(id);
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reveal = el => el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  const STATUS = {
    filled: "Filled",
    street: "Street match",
    chosen: "Picked",
    repaired: "Leading zero fixed",
    ambiguous: "Pick one",
    notfound: "Not found",
    badzip: "Check ZIP",
    kept: "Already had ZIP",
  };

  // ---------- Upload ----------
  function guess(names) {
    const h = header.map(x => x.toLowerCase().replace(/[^a-z0-9]/g, ""));
    for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; }
    for (const n of names) { const i = h.findIndex(x => x.includes(n)); if (i >= 0) return i; }
    return -1;
  }
  function fillSelect(sel, idx, allowNone, noneLabel) {
    sel.innerHTML = "";
    if (allowNone) sel.add(new Option(noneLabel, "-1"));
    header.forEach((h, i) => sel.add(new Option(h || "(column " + (i + 1) + ")", String(i))));
    sel.value = String(idx >= 0 ? idx : allowNone ? -1 : 0);
  }
  function loadText(text, name) {
    const all = parseCSV(text);
    if (all.length < 2) { alertBox("That file has no data rows."); return; }
    header = all[0];
    const w = Math.max(...all.map(r => r.length));
    while (header.length < w) header.push("");
    rows = all.slice(1).map(r => { while (r.length < w) r.push(""); return r; });
    fileName = name || "zips.csv";
    $("file-info").classList.remove("error");
    $("file-info").textContent = fileName + " · " + rows.length.toLocaleString() + " rows, " + header.length + " columns";
    fillSelect($("col-city"), guess(["city", "town", "municipality", "locality"]), false);
    fillSelect($("col-state"), guess(["state", "st", "province", "region"]), false);
    fillSelect($("col-zip"), guess(["zip", "zipcode", "postalcode", "postcode", "postal"]), true, "(add a new ZIP column)");
    fillSelect($("col-street"), guess(["street", "address1", "address", "streetaddress", "addr", "addressline1"]), true, "(none)");
    $("step-columns").hidden = false;
    $("step-results").hidden = true;
    reveal($("step-columns"));
    $("col-city").focus({ preventScroll: true });
  }
  function alertBox(msg) { const el = $("file-info"); el.textContent = msg; el.classList.add("error"); }
  function readFile(f) {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => loadText(String(r.result), f.name);
    r.onerror = () => alertBox("Couldn't read that file.");
    r.readAsText(f);
  }
  $("file").addEventListener("change", e => readFile(e.target.files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => readFile(e.dataTransfer.files[0]));
  $("load-sample").addEventListener("click", () => loadText(
    "Name,Street,City,State,Zip\n" +
    "Ann Lee,1 Main St,Wakefield,MA,\n" +
    "Bo Chen,25 Elm St,Wakefield,Massachusetts,1880\n" +
    "Cy Park,1 City Hall Sq,Boston,MA,\n" +
    "Di Ross,200 E Main St,Burlington,VT,\n" +
    "Ed Fox,10 Oak Ave,Saint Louis,MO,\n" +
    "Flo Kim,5 Pine Rd,Springfield,IL,62701\n" +
    "Gus Hall,9 Nowhere Ln,Notatown,ZZ,\n" +
    "Hal Diaz,42 Church St,Stowe,VT,\n", "sample.csv"));

  // ---------- Fill ----------
  function cols() {
    return {
      city: +$("col-city").value, state: +$("col-state").value,
      zip: +$("col-zip").value, street: +$("col-street").value,
    };
  }
  function repairZip(raw) {
    const t = String(raw).trim();
    const m = t.match(/^(\d{1,5})(?:[- ]?(\d{4}))?$/);
    if (!m) return null;
    const digits = t.replace(/\D/g, "");
    if (digits.length >= 3 && digits.length <= 4) return digits.padStart(5, "0");
    if (digits.length === 7 || digits.length === 8) { const d = digits.padStart(9, "0"); return d.slice(0, 5) + "-" + d.slice(5); }
    if (digits.length === 9) return digits.slice(0, 5) + "-" + digits.slice(5);
    return t;
  }

  function fillAll(moveFocus) {
    const c = cols();
    const repair = $("opt-repair").checked;
    results = rows.map(r => {
      const existing = c.zip >= 0 ? String(r[c.zip]).trim() : "";
      const state = normState(r[c.state]);
      if (existing) {
        if (repair) {
          const fixed = repairZip(existing);
          if (fixed && fixed !== existing) return { zip: fixed, status: "repaired", orig: existing };
          if (!fixed) return { zip: existing, status: "badzip", note: "Not a ZIP format" };
        }
        const z5 = existing.slice(0, 5);
        if (/^\d{5}/.test(existing) && state && ZIP_STATE.has(z5) && ZIP_STATE.get(z5) !== state)
          return { zip: existing, status: "badzip", note: z5 + " is in " + ZIP_STATE.get(z5) };
        return { zip: existing, status: "kept" };
      }
      if (!state || !ZIPDATA[state]) return { zip: "", status: "notfound", note: "Unknown state" };
      const hit = lookupCity(state, r[c.city]);
      if (!hit) return { zip: "", status: "notfound", note: "City not in " + state };
      const cands = hit.std.length ? hit.std : hit.other;
      if (cands.length === 1) return { zip: cands[0], status: "filled", note: hit.std.length ? "" : "PO Box / unique ZIP" };
      return { zip: "", status: "ambiguous", cands, note: cands.length + " ZIPs" };
    });
    if (moveFocus) filter = "all"; // a fresh run starts on the full list
    render();
    $("step-results").hidden = false;
    if (moveFocus) { reveal($("step-results")); $("results-title").focus({ preventScroll: true }); }
    if (c.street >= 0 && countAmbiguousWithStreet() > 0) censusLookup();
  }

  // ---------- Census street lookup (JSONP) ----------
  let jsonpSeq = 0;
  function jsonp(url, ms) {
    return new Promise((resolve, reject) => {
      const cb = "__zipcb" + (++jsonpSeq);
      const s = document.createElement("script");
      const done = () => { delete window[cb]; s.remove(); clearTimeout(t); };
      const t = setTimeout(() => { done(); reject(new Error("timeout")); }, ms);
      window[cb] = data => { done(); resolve(data); };
      s.onerror = () => { done(); reject(new Error("network")); };
      s.src = url + "&callback=" + cb;
      document.head.appendChild(s);
    });
  }
  async function censusZip(street, city, state) {
    const u = "https://geocoding.geo.census.gov/geocoder/locations/address?benchmark=Public_AR_Current&format=jsonp" +
      "&street=" + encodeURIComponent(street) + "&city=" + encodeURIComponent(city) + "&state=" + encodeURIComponent(state);
    const data = await jsonp(u, 20000);
    const m = data && data.result && data.result.addressMatches && data.result.addressMatches[0];
    return m && m.addressComponents && m.addressComponents.zip || "";
  }
  function countAmbiguousWithStreet() {
    const c = cols();
    if (c.street < 0) return 0;
    return results.filter((x, i) => x.status === "ambiguous" && String(rows[i][c.street]).trim()).length;
  }
  let censusRunning = false;
  async function censusLookup() {
    if (censusRunning) return;
    const c = cols();
    const status = $("census-status");
    if (c.street < 0) { status.textContent = "Pick a Street column in step 2 first."; return; }
    const todo = results.map((x, i) => i).filter(i => results[i].status === "ambiguous" && String(rows[i][c.street]).trim());
    if (!todo.length) { status.textContent = "No “pick one” rows with a street to look up."; return; }
    censusRunning = true;
    $("census").disabled = true;
    let done = 0, found = 0, failed = 0, reached = 0, next = 0;
    const update = () => { status.textContent = "Street lookup: " + done + " of " + todo.length + " (" + found + " matched)"; };
    update();
    const worker = async () => {
      while (next < todo.length && failed < 5) {
        const i = todo[next++];
        const r = rows[i], res = results[i];
        try {
          const z = await censusZip(r[c.street], r[c.city], normState(r[c.state]));
          if (z && res.status === "ambiguous") { results[i] = { zip: z, status: "street", note: "US Census match" }; found++; }
          else if (!z && res.status === "ambiguous") res.note = res.cands.length + " ZIPs · no street match";
          failed = 0; reached++;
        } catch (e) { failed++; }
        done++; update();
        if (done % 10 === 0) render();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    censusRunning = false;
    $("census").disabled = false;
    render();
    if (failed >= 5 || !reached) status.textContent = "Couldn't reach the US Census Geocoder (offline or blocked). Matched " + found + " before stopping; pick the rest from the lists.";
    else status.textContent = "Street lookup done: " + found + " of " + todo.length + " matched.";
  }
  $("census").addEventListener("click", censusLookup);

  // ---------- Render ----------
  const PREVIEW_LIMIT = 500;
  const NEEDS = ["ambiguous", "notfound", "badzip"];
  const rowLabel = i => i + (fileName === "addresses.csv" ? 1 : 2); // CSV rows count the header line
  function plural(n, one, many) { return n.toLocaleString() + " " + (n === 1 ? one : many); }
  function render() {
    // Remember what had keyboard focus so rebuilding the table doesn't throw the user back to the top
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.focus : null;

    const c = cols();
    const counts = {};
    results.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);
    const order = ["filled", "street", "chosen", "repaired", "kept", "ambiguous", "badzip", "notfound"];
    const attention = NEEDS.reduce((n, s) => n + (counts[s] || 0), 0);
    const ok = results.length - attention;
    $("summary").textContent = attention
      ? plural(ok, "row has", "rows have") + " a ZIP. " + plural(attention, "row needs", "rows need") + " your attention."
      : "All " + plural(results.length, "row has", "rows have") + " a ZIP.";
    $("census").hidden = !counts.ambiguous;
    $("download-note").textContent = attention
      ? plural(attention, "row", "rows") + " will have a blank or unchecked ZIP in the file."
      : "";

    $("filters").innerHTML = "";
    const mk = (key, label, n) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.focus = "filter-" + key;
      b.setAttribute("aria-pressed", String(filter === key));
      b.textContent = label;
      if (n != null) { const sp = document.createElement("span"); sp.className = "count"; sp.textContent = n.toLocaleString(); b.appendChild(sp); }
      b.onclick = () => { filter = key; render(); };
      $("filters").appendChild(b);
    };
    if (counts[filter] == null && filter !== "all" && filter !== "attention") filter = "all";
    mk("all", "All rows", results.length);
    if (attention) mk("attention", "Needs attention", attention);
    order.filter(s => counts[s]).forEach(s => mk(s, STATUS[s], counts[s]));

    const show = [c.street, c.city, c.state].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
    const first = header.findIndex((h, i) => !show.includes(i) && i !== c.zip);
    if (first >= 0) show.unshift(first);
    // ZIP and status come first: they are the answer, and they stay visible on narrow screens
    $("preview").tHead.innerHTML = '<tr><th scope="col">Row</th><th scope="col">ZIP</th><th scope="col">Status</th>' +
      show.map(i => `<th scope="col">${esc(header[i])}</th>`).join("") + "</tr>";
    const body = $("preview").tBodies[0];
    body.innerHTML = "";
    let shown = 0, matching = 0;
    results.forEach((res, i) => {
      // Rows picked from a list stay in the "Needs attention" view so they don't vanish mid-task
      const want = filter === "all" ? true :
        filter === "attention" ? NEEDS.includes(res.status) || (res.status === "chosen" && res.cands) : res.status === filter;
      if (!want) return;
      matching++;
      if (shown >= PREVIEW_LIMIT) return;
      shown++;
      const tr = document.createElement("tr");
      const n = rowLabel(i);
      tr.innerHTML = `<td>${n}</td>`;
      const zt = document.createElement("td"); zt.className = "zip";
      if (res.status === "ambiguous" || (res.status === "chosen" && res.cands)) {
        const sel = document.createElement("select");
        sel.add(new Option("Pick ZIP…", ""));
        res.cands.forEach(z => sel.add(new Option(z, z)));
        sel.value = res.zip;
        sel.dataset.focus = "zip-" + i;
        sel.setAttribute("aria-label", "ZIP for row " + n);
        sel.onchange = () => {
          res.zip = sel.value; res.status = sel.value ? "chosen" : "ambiguous";
          render();
        };
        zt.appendChild(sel);
      } else zt.textContent = res.zip;
      tr.appendChild(zt);
      const st = document.createElement("td");
      st.innerHTML = `<span class="tag s-${res.status}">${STATUS[res.status]}</span>` +
        (res.orig ? ` <span class="opt">was ${esc(res.orig)}</span>` : "") +
        (res.note ? ` <span class="opt">${esc(res.note)}</span>` : "");
      tr.appendChild(st);
      tr.insertAdjacentHTML("beforeend", show.map(ci => `<td>${esc(rows[i][ci])}</td>`).join(""));
      body.appendChild(tr);
    });
    $("more-rows").textContent = matching > shown ? `Showing the first ${shown.toLocaleString()} of ${matching.toLocaleString()} rows. The download includes every row.` : "";

    if (focusKey) {
      const back = document.querySelector(`[data-focus="${focusKey}"]`) ||
        document.querySelector('#filters [aria-pressed="true"]');
      if (back) back.focus({ preventScroll: true });
    }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]); }

  // ---------- Download ----------
  function buildOutput() {
    const c = cols();
    const excel = $("opt-excel").checked, withStatus = $("opt-status").checked;
    const outHeader = header.slice();
    let zipCol = c.zip;
    if (zipCol < 0) { zipCol = outHeader.length; outHeader.push("Zip"); }
    if (withStatus) outHeader.push("ZIP status");
    const out = [outHeader];
    rows.forEach((r, i) => {
      const row = r.slice();
      const res = results[i];
      let z = res.zip || "";
      if (excel && z) z = '="' + z + '"';
      row[zipCol] = z;
      if (withStatus) row.push(STATUS[res.status] + (res.note ? " (" + res.note + ")" : ""));
      out.push(row);
    });
    return toCSV(out);
  }
  $("download").addEventListener("click", () => {
    const blob = new Blob(["﻿" + buildOutput()], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName.replace(/\.(csv|txt)$/i, "") + "_with_zips.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  async function runFill(btn, msg, label) {
    msg.textContent = ""; msg.classList.remove("error");
    btn.setAttribute("aria-busy", "true"); btn.textContent = "Loading ZIP list…";
    try { await loadData(); fillAll(true); }
    catch (e) {
      msg.textContent = e.message + ". Check your connection and try again.";
      msg.classList.add("error");
    }
    finally { btn.removeAttribute("aria-busy"); btn.textContent = label; }
  }
  $("run").addEventListener("click", () => {
    if ($("run").getAttribute("aria-busy")) return;
    runFill($("run"), $("run-msg"), "Fill ZIP codes");
  });
  ["opt-repair", "col-city", "col-state", "col-zip"].forEach(id => $(id).addEventListener("change", () => {
    if (!$("step-results").hidden) fillAll();
  }));

  // ---------- Type-in mode ----------
  const entryBody = $("entry").tBodies[0];
  const FIELDS = ["street", "city", "state"];
  const LABELS = { street: "Street", city: "City", state: "State" };
  const PLACEHOLDERS = { street: "Street", city: "City", state: "State" };
  function renumber() {
    [...entryBody.rows].forEach((tr, i) => {
      tr.cells[0].textContent = i + 1;
      FIELDS.forEach(f => tr.querySelector(`[data-f="${f}"]`).setAttribute("aria-label", LABELS[f] + ", row " + (i + 1)));
      tr.querySelector(".rm button").setAttribute("aria-label", "Remove row " + (i + 1));
    });
  }
  const X_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>';
  function addRow(vals = []) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td></td>" + FIELDS.map((f, k) =>
      `<td class="${f === "state" ? "st" : "sr-" + f}"><input data-f="${f}" placeholder="${PLACEHOLDERS[f]}" autocomplete="off"` +
      `${f === "state" ? ' autocapitalize="characters" maxlength="20"' : ""} value="${esc(vals[k] || "")}"></td>`).join("") +
      `<td class="rm"><button type="button" title="Remove row">${X_ICON}</button></td>`;
    tr.querySelector(".rm button").onclick = () => {
      // Keep keyboard focus in the table: move to the row that takes this one's place
      const next = tr.nextElementSibling || tr.previousElementSibling;
      tr.remove();
      if (!entryBody.rows.length) addRow();
      renumber();
      const target = (next && next.isConnected ? next : entryBody.rows[0]).querySelector(".rm button");
      target.focus();
    };
    entryBody.appendChild(tr); renumber();
    return tr;
  }
  function entryRows() {
    return [...entryBody.rows].map(tr => FIELDS.map(f => tr.querySelector(`[data-f="${f}"]`).value.trim()))
      .filter(r => r.some(Boolean));
  }
  for (let i = 0; i < 5; i++) addRow();
  $("add-row").onclick = () => addRow().querySelector("input").focus();
  $("clear-rows").onclick = () => {
    entryBody.innerHTML = ""; for (let i = 0; i < 5; i++) addRow();
    $("step-results").hidden = true;
    entryBody.querySelector("input").focus();
  };
  // Enter moves down; typing in the last row adds a new one
  entryBody.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    e.preventDefault();
    const tr = e.target.closest("tr"), f = e.target.dataset.f;
    const next = tr.nextElementSibling || addRow();
    next.querySelector(`[data-f="${f}"]`).focus();
  });
  entryBody.addEventListener("input", e => {
    if (e.target.closest("tr") === entryBody.lastElementChild && e.target.value) addRow();
  });
  // Paste rows from a spreadsheet (tab separated) or "street, city, state" lines
  entryBody.addEventListener("paste", e => {
    const text = (e.clipboardData || window.clipboardData).getData("text");
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    let tr = e.target.closest("tr");
    const startF = FIELDS.indexOf(e.target.dataset.f);
    const lines = text.replace(/\r/g, "").split("\n").filter(l => l.trim());
    lines.forEach((line, li) => {
      const cells = line.includes("\t") ? line.split("\t") : parseCSV(line)[0] || [line];
      if (li > 0) tr = tr.nextElementSibling || addRow();
      cells.forEach((v, k) => { const inp = tr.querySelector(`[data-f="${FIELDS[startF + k]}"]`); if (inp) inp.value = v.trim(); });
    });
    if (tr === entryBody.lastElementChild) addRow();
  });
  $("run-typed").addEventListener("click", async () => {
    if ($("run-typed").getAttribute("aria-busy")) return;
    const data = entryRows();
    const msg = $("typed-msg");
    if (!data.length) {
      msg.textContent = "Enter at least one address first."; msg.classList.add("error");
      entryBody.querySelector("input").focus();
      return;
    }
    header = ["Street", "City", "State", "Zip"];
    rows = data.map(r => [...r, ""]);
    fileName = "addresses.csv";
    fillSelect($("col-street"), 0, true, "(none)");
    fillSelect($("col-city"), 1, false);
    fillSelect($("col-state"), 2, false);
    fillSelect($("col-zip"), 3, true, "(add a new ZIP column)");
    runFill($("run-typed"), msg, "Get ZIP codes");
  });

  // ---------- Mode switch ----------
  function setMode(m) {
    $("mode-type").setAttribute("aria-selected", String(m === "type"));
    $("mode-csv").setAttribute("aria-selected", String(m === "csv"));
    $("mode-type").tabIndex = m === "type" ? 0 : -1;
    $("mode-csv").tabIndex = m === "csv" ? 0 : -1;
    $("step-type").hidden = m !== "type";
    $("step-upload").hidden = m !== "csv";
    $("step-columns").hidden = m !== "csv" || !rows.length || fileName === "addresses.csv";
    $("results-num").textContent = m === "type" ? "2" : "3";
    $("step-results").hidden = true;
  }
  $("mode-type").onclick = () => setMode("type");
  $("mode-csv").onclick = () => setMode("csv");
  // Arrow keys move between tabs (WAI-ARIA Authoring Practices tabs pattern)
  document.querySelector(".modes").addEventListener("keydown", e => {
    const keys = { ArrowLeft: 1, ArrowRight: 1, Home: 1, End: 1 };
    if (!keys[e.key]) return;
    e.preventDefault();
    const target = e.key === "Home" ? "type" : e.key === "End" ? "csv" :
      document.activeElement.id === "mode-type" ? "csv" : "type";
    setMode(target);
    $("mode-" + target).focus();
  });

  // Fetch the ZIP list while the page is idle, so the first click doesn't wait on it
  (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => loadData().catch(() => {}));

  // expose pure helpers for tests
  window.ZipFiller = { parseCSV, toCSV, normState, normCity, repairZip, lookupCity, loadData, buildOutput };
})();
