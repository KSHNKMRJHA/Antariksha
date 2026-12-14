/**
 * Offline loader for Antariksha v2_cards (354 cards + 3,188 J2000 sky stars).
 */

export function createV2CardsStore(fetchJsonFn) {
  let cardsCachePromise = null;
  let skyCachePromise = null;

  async function loadSkyCatalog() {
    if (!skyCachePromise) {
      skyCachePromise = fetchJsonFn("/data/v2_cards/sky_catalog.json").catch(() => ({
        stars: [],
        constellationStars: {},
        cardSkyCoords: {},
        abbrToCardId: {},
        cardToSolarBody: {},
        showerSlugMap: {},
      }));
    }
    return skyCachePromise;
  }

  async function loadCardsBundle() {
    if (!cardsCachePromise) {
      cardsCachePromise = (async () => {
        const [rawCards, sky, manifest] = await Promise.all([
          fetchJsonFn("/data/v2_cards/cards.json"),
          loadSkyCatalog(),
          fetchJsonFn("/data/v2_cards/MEDIA_LICENSE_MANIFEST.json").catch(() => ({})),
        ]);
        const cards = Array.isArray(rawCards?.cards) ? rawCards.cards : Array.isArray(rawCards) ? rawCards : [];
        const coords = sky.cardSkyCoords || {};
        const solarMap = sky.cardToSolarBody || {};
        const constStars = sky.constellationStars || {};
        const showerMap = sky.showerSlugMap || {};
        const abbrByCid = {};
        for (const [abbr, cid] of Object.entries(sky.abbrToCardId || {})) {
          if (abbr !== "SER") abbrByCid[cid] = abbr;
        }
        const enriched = cards.map((card) => {
          const item = { ...card };
          const cid = item.id;
          if (item.imageFile) item.imageUrl = `/data/v2_cards/${item.imageFile.replace(/^\/+/, "")}`;
          if (coords[cid]) item.sky = coords[cid];
          if (solarMap[cid]) item.solarBodyId = solarMap[cid];
          if (showerMap[cid]) item.showerId = showerMap[cid];
          const abbr = abbrByCid[cid];
          if (abbr) {
            item.constAbbr = abbr;
            item.memberStars = (constStars[abbr] || []).slice(0, 14);
          }
          return item;
        });
        return {
          version: "1.2.0",
          language: "en",
          totalCards: enriched.length,
          mediaPolicy: manifest?.policy || "",
          abbrToCardId: sky.abbrToCardId || {},
          cardToSolarBody: solarMap,
          showerSlugMap: showerMap,
          cards: enriched,
        };
      })();
    }
    return cardsCachePromise;
  }

  async function queryCards(params) {
    const bundle = await loadCardsBundle();
    const cardId = (params.get("id") || "").trim();
    const catFilter = (params.get("category") || "").trim().toLowerCase();
    const needle = (params.get("q") || "").trim().toLowerCase();
    if (cardId) {
      const match = bundle.cards.find((c) => c.id === cardId);
      if (!match) return { status: 404, body: { error: "Card not found." } };
      return { status: 200, body: { card: match } };
    }
    let filtered = bundle.cards;
    if (catFilter && catFilter !== "all") {
      filtered = filtered.filter((c) => (c.category || "").toLowerCase() === catFilter);
    }
    if (needle) {
      filtered = filtered.filter((c) =>
        `${c.name || ""} ${c.category || ""} ${c.subtitle || ""} ${c.about || ""} ${c.constAbbr || ""}`
          .toLowerCase()
          .includes(needle)
      );
    }
    return {
      status: 200,
      body: {
        ...bundle,
        totalCards: filtered.length,
        cards: filtered,
      },
    };
  }

  return { loadSkyCatalog, loadCardsBundle, queryCards };
}
