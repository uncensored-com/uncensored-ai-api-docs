// `live` names the GET /v1/models type behind each table with a Cost column, in
// page order. Those tables then follow the API: listed prices replace the
// written ones, models the table lacks are added, and models the API no longer
// lists are tagged. If the request fails, the written rows stay as they are.
export const ModelCards = ({ live = [] }) => {
  const MODELS_ENDPOINT = "https://api.uncensored.com/api/v1/models";

  const COPY_ICON =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  const CHECK_ICON =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const SEARCH_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

  useEffect(() => {
    let cancelled = false;

    const findCol = (headers, name) =>
      headers.findIndex((h) => h === name.toLowerCase());

    const escapeHtml = (s) =>
      String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

    // The listed price as HTML, or null when the API publishes none.
    const listedCost = (pricing) => {
      // A price as a number, or null when it isn't one.
      const amount = (price) => {
        const usd = price && price.usd;
        const n = typeof usd === "string" && usd.trim() ? Number(usd) : usd;
        return Number.isFinite(n) && n >= 0 ? n : null;
      };
      const size = (k) => parseFloat(k) * (/k$/i.test(k) ? 1000 : 1);
      const sorted = (tiers) => Object.entries(tiers || {}).sort((a, b) => size(a[0]) - size(b[0]));
      const code = (n, per) =>
        "<code>$" +
        n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) +
        per +
        "</code>";
      const one = (price, per, after) => (amount(price) === null ? "" : code(amount(price), per) + after);
      // Neighbouring sizes with the same price share one entry.
      const each = (tiers, per, after) => {
        const groups = [];
        sorted(tiers).forEach(([name, price]) => {
          const n = amount(price);
          if (n === null) return;
          const last = groups[groups.length - 1];
          if (last && last.n === n) last.names.push(escapeHtml(name));
          else groups.push({ names: [escapeHtml(name)], n });
        });
        return groups.map((g) => g.names.join(" / ") + " " + code(g.n, per) + after).join(", ");
      };
      const withExtra = (base, label, extra) => (base && extra ? base + "; " + label + " " + extra : base);

      const p = pricing || {};
      let html = "";
      if (p.unit === "per_second") {
        html = withExtra(
          p.per_second ? each(p.per_second, "/sec", "") : one(p.default, "/sec", ""),
          "with audio",
          each(p.per_second_with_audio, "/sec", "")
        );
      } else if (p.unit === "per_job") {
        html = withExtra(
          p.per_job ? each(p.per_job, "", " flat") : one(p.default, "", " flat"),
          "over 81 frames (about 5 seconds)",
          each(p.per_job_extended, "", " flat")
        );
      } else if (p.unit === "per_megapixel") {
        html = one(p.default, "", " per megapixel");
      } else if (p.quality) {
        html = sorted(p.quality)
          .map(([name, levels]) => {
            const prices = Object.entries(levels || {})
              .filter(([, price]) => amount(price) !== null)
              .map(([level, price]) => escapeHtml(level) + " " + one(price, "", ""));
            return prices.length ? escapeHtml(name) + ": " + prices.join(", ") : "";
          })
          .filter(Boolean)
          .join("; ");
      } else if (p.resolutions) {
        html = each(p.resolutions, "", "");
      } else {
        html = one(p.generation || p.inpaint, "", "");
      }
      return html || null;
    };

    // Table cells for a model that only the API knows, in the table's own columns.
    const cellsFor = (m, headers) => {
      const spec = m.model_spec || {};
      const c = spec.constraints || {};
      const kind = c.model_type || "";
      const options = [
        ["seconds", c.durations && c.durations.length ? [c.durations[0] + " to " + c.durations[c.durations.length - 1]] : []],
        ["resolution", c.resolutions || []],
        ["aspect_ratio", c.aspect_ratios || []],
      ]
        .filter(([, values]) => values.length)
        .map(([name, values]) => "<code>" + name + "</code> (" + values.map(escapeHtml).join(", ") + ")");
      const columns = {
        "model id": escapeHtml(m.id),
        "display name": escapeHtml(spec.name || m.id),
        type: escapeHtml(kind.charAt(0).toUpperCase() + kind.slice(1)),
        cost: listedCost(spec.pricing) || "Not published",
        eta: c.eta_seconds ? "~" + Number(c.eta_seconds) + "s" : "",
        "optional supported params": options.join(", "),
      };
      return headers.map((h) => {
        const td = document.createElement("td");
        td.innerHTML = columns[h] || "";
        return td;
      });
    };

    const buildCard = (cells, map) => {
      const cell = (i) => (i > -1 && cells[i] ? cells[i] : null);
      const txt = (i) => (cell(i) ? cell(i).textContent.trim() : "");
      const html = (i) => (cell(i) ? cell(i).innerHTML.trim() : "");

      const id = txt(map.id);
      const name = map.name > -1 ? txt(map.name) : id;

      const card = document.createElement("div");
      card.className = "mc-card";
      card.dataset.id = id;
      card.dataset.search = (
        id + " " + name + " " + txt(map.type)
      ).toLowerCase();

      const metaBits = [];
      if (map.status > -1 && html(map.status))
        metaBits.push('<span class="mc-status">' + html(map.status) + "</span>");
      if (map.type > -1 && txt(map.type))
        metaBits.push('<span class="mc-tag">' + escapeHtml(txt(map.type)) + "</span>");
      if (map.cost > -1 && html(map.cost))
        metaBits.push('<span class="mc-cost">' + html(map.cost) + "</span>");
      if (map.eta > -1 && txt(map.eta))
        metaBits.push('<span class="mc-eta">' + escapeHtml(txt(map.eta)) + "</span>");

      const params = [];
      if (map.req > -1 && html(map.req))
        params.push(
          '<div class="mc-param"><span class="mc-plabel">Required</span><span class="mc-pval">' +
            html(map.req) +
            "</span></div>"
        );
      if (map.opt > -1 && html(map.opt))
        params.push(
          '<div class="mc-param"><span class="mc-plabel">Optional</span><span class="mc-pval">' +
            html(map.opt) +
            "</span></div>"
        );

      card.innerHTML =
        '<div class="mc-head">' +
        '<div class="mc-left">' +
        '<div class="mc-title">' +
        escapeHtml(name) +
        "</div>" +
        '<div class="mc-idrow"><code class="mc-id">' +
        escapeHtml(id) +
        '</code><button type="button" class="mc-copy" title="Copy model ID" aria-label="Copy model ID ' +
        escapeHtml(id) +
        '">' +
        COPY_ICON +
        "</button></div>" +
        "</div>" +
        (metaBits.length ? '<div class="mc-meta">' + metaBits.join("") + "</div>" : "") +
        "</div>" +
        (params.length ? '<div class="mc-params">' + params.join("") + "</div>" : "");

      const btn = card.querySelector(".mc-copy");
      if (btn) {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          // navigator.clipboard is undefined outside a secure context, and the
          // write can be rejected; without these guards the click throws.
          if (!navigator.clipboard || !navigator.clipboard.writeText) return;
          navigator.clipboard
            .writeText(id)
            .then(() => {
              btn.innerHTML = CHECK_ICON;
              btn.classList.add("copied");
              setTimeout(() => {
                btn.innerHTML = COPY_ICON;
                btn.classList.remove("copied");
              }, 1200);
            })
            .catch(() => {});
        });
      }
      return card;
    };

    const liveTables = [];
    let listed = null;

    const applyLive = () => {
      if (cancelled || !listed) return;
      liveTables.splice(0).forEach(({ type, headers, map, list, refresh }) => {
        const byId = new Map(listed.filter((m) => m.type === type).map((m) => [m.id, m]));
        if (!byId.size) return;
        list.querySelectorAll(".mc-card").forEach((card) => {
          const m = byId.get(card.dataset.id);
          byId.delete(card.dataset.id);
          const meta = card.querySelector(".mc-meta");
          if (!m) {
            const status = card.querySelector(".mc-status");
            if (status && /deprecated|unlisted/i.test(status.textContent)) return;
            meta.insertAdjacentHTML("afterbegin", '<span class="mc-tag">Unlisted</span>');
            if (status) status.remove();
            return;
          }
          const html = listedCost((m.model_spec || {}).pricing);
          const cost = card.querySelector(".mc-cost");
          if (!html || !cost) return;
          // A written cost that already says this may add a note: keep it.
          const probe = document.createElement("span");
          probe.innerHTML = html;
          if (!cost.textContent.includes(probe.textContent)) cost.innerHTML = html;
        });
        const added = Array.from(byId.values()).map((m) => buildCard(cellsFor(m, headers), map));
        list.prepend(...added);
        refresh();
      });
    };

    if (live.length) {
      fetch(MODELS_ENDPOINT + "?type=" + (live.length === 1 ? live[0] : "all"), {
        headers: { Accept: "application/json" },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          listed = json && Array.isArray(json.data) ? json.data : null;
          applyLive();
        })
        .catch(() => {});
    }

    let pricedTables = 0;
    const enhance = () => {
      if (cancelled) return;
      document.querySelectorAll("table").forEach((table) => {
        if (table.dataset.cardsEnhanced) return;
        const headers = Array.from(table.querySelectorAll("thead th")).map((th) =>
          th.textContent.trim().toLowerCase()
        );
        // Only transform model tables (first column is "Model ID").
        if (headers[0] !== "model id") return;
        table.dataset.cardsEnhanced = "true";

        const map = {
          id: 0,
          status: findCol(headers, "status"),
          name: findCol(headers, "display name"),
          type: findCol(headers, "type"),
          cost: findCol(headers, "cost"),
          eta: findCol(headers, "eta"),
          req: findCol(headers, "required params"),
          opt: findCol(headers, "optional supported params"),
        };

        const rows = Array.from(table.querySelectorAll("tbody tr"));

        const wrap = document.createElement("div");
        wrap.className = "mc-wrap";

        const list = document.createElement("div");
        list.className = "mc-list";
        rows.forEach((tr) => list.appendChild(buildCard(Array.from(tr.children), map)));

        const count = document.createElement("div");
        count.className = "mc-count";
        const setCount = (n) => (count.textContent = n + (n === 1 ? " model" : " models"));
        setCount(rows.length);

        const empty = document.createElement("div");
        empty.className = "mc-empty";
        empty.textContent = "No models match your search.";
        empty.style.display = "none";

        let query = "";
        const refresh = () => {
          let n = 0;
          let last = null;
          list.querySelectorAll(".mc-card").forEach((c) => {
            const show = !query || c.dataset.search.indexOf(query) !== -1;
            c.style.display = show ? "" : "none";
            c.classList.remove("mc-last-visible");
            if (show) {
              n++;
              last = c;
            }
          });
          // :last-child still matches a card hidden by the filter, so mark the
          // last visible one to keep a dangling divider off the bottom row.
          if (last) last.classList.add("mc-last-visible");
          setCount(n);
          empty.style.display = n ? "none" : "";
        };

        // Search only when there are enough rows to warrant it.
        if (rows.length >= 6) {
          const box = document.createElement("div");
          box.className = "mc-search-box";
          box.innerHTML = SEARCH_ICON;
          const input = document.createElement("input");
          input.type = "text";
          input.className = "mc-search";
          input.placeholder = "Search models…";
          input.setAttribute("aria-label", "Search models");
          box.appendChild(input);
          input.addEventListener("input", () => {
            query = input.value.trim().toLowerCase();
            refresh();
          });
          wrap.appendChild(box);
        }

        wrap.appendChild(count);
        wrap.appendChild(list);
        wrap.appendChild(empty);
        table.insertAdjacentElement("beforebegin", wrap);
        table.style.display = "none";

        if (map.cost > -1) {
          const type = live[pricedTables++];
          if (type) liveTables.push({ type, headers, map, list, refresh });
        }
      });
      applyLive();
    };

    enhance();
    const raf = requestAnimationFrame(enhance);
    const t = setTimeout(enhance, 300);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, []);

  const css = `
    .mc-wrap {
      --mc-fg: #1a1a1a;
      --mc-muted: #6b7280;
      --mc-field-bg: transparent;
      --mc-field-border: rgba(0,0,0,0.14);
      --mc-field-border-hover: rgba(0,0,0,0.30);
      --mc-focus-ring: rgba(0,0,0,0.07);
      --mc-code-bg: rgba(0,0,0,0.045);
      --mc-divider: rgba(0,0,0,0.08);
      --mc-row-hover: rgba(0,0,0,0.018);
      margin: 1rem 0 1.5rem;
    }
    :is(.dark) .mc-wrap {
      --mc-fg: #f3f4f6;
      --mc-muted: #9ca3af;
      --mc-field-border: rgba(255,255,255,0.16);
      --mc-field-border-hover: rgba(255,255,255,0.36);
      --mc-focus-ring: rgba(255,255,255,0.09);
      --mc-code-bg: rgba(255,255,255,0.07);
      --mc-divider: rgba(255,255,255,0.08);
      --mc-row-hover: rgba(255,255,255,0.025);
    }

    .mc-search-box { position: relative; display: flex; align-items: center; }
    .mc-search-box svg { position: absolute; left: 14px; color: var(--mc-muted); pointer-events: none; }
    .mc-search {
      width: 100%; box-sizing: border-box;
      padding: 11px 14px 11px 42px; font-size: 15px;
      color: var(--mc-fg); background: var(--mc-field-bg);
      border: 1px solid var(--mc-field-border); border-radius: 10px; outline: none;
      transition: border-color .12s ease, box-shadow .12s ease;
    }
    .mc-search::placeholder { color: var(--mc-muted); }
    .mc-search:hover { border-color: var(--mc-field-border-hover); }
    .mc-search:focus { border-color: var(--mc-field-border-hover); box-shadow: 0 0 0 3px var(--mc-focus-ring); }

    .mc-count { font-size: 13px; color: var(--mc-muted); margin: 16px 2px 2px; }
    .mc-list { display: flex; flex-direction: column; }

    /* Borderless rows separated only by a thin divider */
    .mc-card {
      padding: 18px 8px;
      border-bottom: 1px solid var(--mc-divider);
      border-radius: 8px;
      transition: background .12s ease;
    }
    .mc-card:last-child, .mc-card.mc-last-visible { border-bottom: none; }
    .mc-card:hover { background: var(--mc-row-hover); }

    /* The two halves share the row only while both fit. A model with a long
       per-resolution price list pushes the meta onto its own line instead of
       squeezing the name and ID into a sliver. */
    .mc-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 16px; }
    .mc-left { min-width: 0; flex: 1 1 260px; }
    .mc-title { font-size: 15px; font-weight: 600; color: var(--mc-fg); line-height: 1.3; }
    .mc-idrow { display: flex; align-items: center; gap: 7px; margin-top: 7px; max-width: 100%; }
    .mc-id {
      font-size: 12.5px; font-weight: 500;
      padding: 2px 7px; border-radius: 6px;
      background: var(--mc-code-bg); color: var(--mc-fg);
      min-width: 0;
      /* break-all split IDs one character per line once the column was starved;
         anywhere only breaks when the word genuinely cannot fit. */
      overflow-wrap: anywhere;
    }
    .mc-copy {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 2px; color: var(--mc-muted);
      background: transparent; border: none; border-radius: 4px;
      cursor: pointer; opacity: 0; transition: opacity .12s ease, color .12s ease;
    }
    .mc-card:hover .mc-copy { opacity: .7; }
    .mc-copy:hover { opacity: 1; color: var(--mc-fg); }
    .mc-copy:focus-visible { opacity: 1; color: var(--mc-fg); outline: 2px solid currentColor; outline-offset: 1px; }
    .mc-copy.copied { color: #16a34a; opacity: 1; }

    /* A device without hover never reveals the button, whatever its width, so
       show it outright and give it a finger-sized target. */
    @media (hover: none) {
      .mc-copy { opacity: .7; padding: 6px; margin: -4px; }
    }

    /* flex-shrink: 0 here used to let a long cost string overflow its own box
       and spill leftwards across the title. */
    .mc-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 14px; flex: 1 1 auto; min-width: 0; text-align: right; }
    .mc-meta code { background: transparent; padding: 0; font-size: 13px; color: var(--mc-fg); }
    .mc-status :is(span, .badge) { vertical-align: middle; }
    .mc-tag { font-size: 12px; color: var(--mc-muted); }
    .mc-cost { font-size: 13px; font-weight: 600; color: var(--mc-fg); }
    .mc-eta { font-size: 12.5px; color: var(--mc-muted); }

    /* Params shown openly (documentation, not hidden behind a toggle) */
    .mc-params { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
    .mc-param { display: grid; grid-template-columns: 84px 1fr; gap: 12px; align-items: start; }
    .mc-plabel { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--mc-muted); padding-top: 2px; }
    .mc-pval { font-size: 13.5px; color: var(--mc-fg); line-height: 1.6; }
    .mc-pval code { font-size: 12px; padding: 1px 5px; border-radius: 5px; background: var(--mc-code-bg); }

    .mc-empty { padding: 24px 8px; font-size: 14px; color: var(--mc-muted); }

    @media (max-width: 600px) {
      .mc-card { padding: 16px 0; }
      .mc-count, .mc-empty { margin-left: 0; padding-left: 0; }
      .mc-search { font-size: 16px; } /* avoid iOS focus zoom */

      /* Column direction makes flex-basis a height, so clear the row-level
         basis rather than let it stretch these blocks. */
      .mc-head { flex-direction: column; flex-wrap: nowrap; gap: 0; }
      .mc-left, .mc-meta { flex: 0 0 auto; }
      .mc-idrow { margin-top: 8px; }
      /* Meta becomes a left-aligned inline group under the ID */
      .mc-meta { justify-content: flex-start; text-align: left; margin-top: 11px; gap: 6px 14px; }

      /* Params stack label-over-value, full width */
      .mc-params { margin-top: 13px; gap: 11px; }
      .mc-param { grid-template-columns: 1fr; gap: 3px; }
      .mc-plabel { padding-top: 0; }
    }
  `;

  return <style dangerouslySetInnerHTML={{ __html: css }} />;
};
