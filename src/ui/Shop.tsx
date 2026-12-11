import { Fragment, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  CONSUMABLES,
  RECOMMENDED_ITEMS,
  SHOP_ITEMS,
  SHOP_ITEM_BY_ID,
  SHOP_ITEM_LIMIT,
  itemComponents,
  shopItemIconUrl,
  successorsOf,
  type ShopCategory,
  type ShopItem,
  type ShopItemId,
} from "../game/items";
import type { EntityId } from "../game/entities";

type BuyResult = { ok: true; item: { name: string } } | { ok: false; error: string };
type SellResult =
  | { ok: true; item: { name: string }; refund: number; undo: boolean }
  | { ok: false; error: string };

export interface OwnedItem {
  id: ShopItemId;
  refund: number;
  undo: boolean;
}

type ShopTab = ShopCategory | "All" | "Recommended";

const CATEGORIES: ShopTab[] = ["All", "Recommended", "Weapon", "Armor", "Relic", "Treasure"];

const CATEGORY_HINTS: Record<ShopTab, string> = {
  All: "Every foundation and ascension in the armory.",
  Recommended: "The shortlist for your Entity, cheapest first.",
  Weapon: "Attack damage, attack speed and execution.",
  Armor: "Health, armor and the speed to hold a road.",
  Relic: "Ability power, mana and burning magic.",
  Treasure: "Gold income and movement for the long game.",
};

/**
 * The lineage strip across the top of the armory. It answers the two
 * questions a player actually has while shopping: what was this built from,
 * and what can it still become? Every chip is a link, so a build path can be
 * walked in either direction without hunting for the item in the grid.
 */
function LineageBar({
  item,
  ownedIds,
  onSelect,
}: {
  item: ShopItem | null;
  ownedIds: ShopItemId[];
  onSelect: (id: ShopItemId) => void;
}) {
  if (!item) {
    return (
      <div className="arm-lineage empty">
        <span className="arm-lineage-title">Lineage</span>
        <p>Pick a relic to trace what it was built from and what it can become.</p>
      </div>
    );
  }

  const components = itemComponents(item).map((id) => SHOP_ITEM_BY_ID[id]);
  const successors = successorsOf(item.id);

  const chip = (node: ShopItem, role: "component" | "current" | "successor") => (
    <button
      key={`${role}-${node.id}`}
      type="button"
      className={`arm-lineage-chip ${role} ${ownedIds.includes(node.id) ? "owned" : ""}`}
      style={{ "--shop-accent": node.accent } as CSSProperties}
      onClick={() => onSelect(node.id)}
      title={role === "successor" ? `${node.name} · ascends for ${node.cost}g` : node.name}
    >
      <img src={shopItemIconUrl(node)} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <span>
        <b>{node.name}</b>
        <small>
          {role === "current"
            ? `${node.cost}g · viewing`
            : role === "successor"
              ? `${node.cost}g · ascends into this`
              : `${node.cost}g · foundation`}
        </small>
      </span>
    </button>
  );

  return (
    <div className="arm-lineage">
      <span className="arm-lineage-title">Lineage</span>
      <div className="arm-lineage-track">
        {components.length > 0 ? (
          components.map((node, index) => (
            <Fragment key={node.id}>
              {index > 0 && <i className="arm-lineage-op">+</i>}
              {chip(node, "component")}
            </Fragment>
          ))
        ) : (
          <span className="arm-lineage-root">Foundation</span>
        )}
        <i className="arm-lineage-arrow">→</i>
        {chip(item, "current")}
        <i className="arm-lineage-arrow">→</i>
        {successors.length > 0 ? (
          successors.map((node, index) => (
            <Fragment key={node.id}>
              {index > 0 && <i className="arm-lineage-op">or</i>}
              {chip(node, "successor")}
            </Fragment>
          ))
        ) : (
          <span className="arm-lineage-end">Ascension complete</span>
        )}
      </div>
    </div>
  );
}

/**
 * A Heroes-of-Newerth-shaped armory: departments down the left, an icon grid
 * in the middle, and one large detail sheet on the right with the build path
 * and a single Buy / Combine button. Buying and selling both work while dead.
 */
export function Shop({
  open,
  gold,
  goldPerSec,
  entity,
  dead,
  owned,
  onBuy,
  onSell,
  onClose,
}: {
  open: boolean;
  gold: number;
  goldPerSec: number;
  entity: EntityId;
  dead: boolean;
  owned: OwnedItem[];
  onBuy: (itemId: ShopItemId) => BuyResult;
  onSell: (itemId: ShopItemId) => SellResult;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<ShopTab>("All");
  const [selectedId, setSelectedId] = useState<ShopItemId | null>(null);

  const ownedIds = useMemo(() => owned.map((item) => item.id), [owned]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const pool =
      tab === "Recommended"
        ? RECOMMENDED_ITEMS[entity].map((id) => SHOP_ITEM_BY_ID[id])
        : SHOP_ITEMS.filter((item) => tab === "All" || item.category === tab);
    return pool.filter((item) => {
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.subtitle.toLowerCase().includes(needle) ||
        item.description.toLowerCase().includes(needle) ||
        item.faction.toLowerCase().includes(needle) ||
        item.stats.join(" ").toLowerCase().includes(needle)
      );
    });
  }, [query, tab, entity]);

  // Keep a valid selection as filters change: the grid always has a detail
  // sheet open on the right, the way a shop should behave.
  useEffect(() => {
    if (!open) return;
    if (selectedId && results.some((item) => item.id === selectedId)) return;
    setSelectedId(results[0]?.id ?? null);
  }, [open, results, selectedId]);

  if (!open) return null;

  const selected = selectedId ? SHOP_ITEM_BY_ID[selectedId] : null;

  const stateOf = (item: ShopItem) => {
    const ingredients = itemComponents(item);
    const missing = ingredients.filter((id) => !ownedIds.includes(id));
    const isOwned = ownedIds.includes(item.id);
    // A recipe consumes its ingredients, so it never needs a free slot.
    const slotsFull = ingredients.length === 0 && ownedIds.length >= SHOP_ITEM_LIMIT;
    const canBuy = !isOwned && missing.length === 0 && !slotsFull && gold >= item.cost;
    const label = isOwned
      ? "Owned"
      : missing.length > 0
        ? `Need ${SHOP_ITEM_BY_ID[missing[0]].name}`
        : slotsFull
          ? "Slots full"
          : gold < item.cost
            ? `Need ${item.cost - gold}g`
            : ingredients.length > 1
              ? "Combine"
              : ingredients.length === 1
                ? "Ascend"
                : "Buy";
    return { ingredients, missing, isOwned, canBuy, label };
  };

  const buy = (itemId: ShopItemId) => {
    const result = onBuy(itemId);
    const draught = CONSUMABLES.some((item) => item.id === itemId);
    setNote(
      result.ok
        ? draught
          ? `Drank ${result.item.name}.`
          : `${result.item.name} equipped.`
        : result.error,
    );
  };

  const sell = (itemId: ShopItemId) => {
    const result = onSell(itemId);
    setNote(
      result.ok
        ? `${result.item.name} sold for ${result.refund}g.`
        : result.error,
    );
  };

  return (
    <div className="overlay shop-overlay" onClick={onClose}>
      <div className="shop-panel" onClick={(event) => event.stopPropagation()}>
        <header className="shop-head">
          <div className="shop-heading">
            <p className="eyebrow">
              {SHOP_ITEMS.filter((item) => item.tier === 1).length} foundations ·{" "}
              {SHOP_ITEMS.filter((item) => item.tier === 2).length} ascensions
            </p>
            <h2 className="panel-title">Armory</h2>
          </div>

          <label className="shop-search">
            <span className="shop-search-icon" aria-hidden="true">
              ⌕
            </span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.metaKey || event.ctrlKey || event.altKey) return;
                if ((event.key === "b" || event.key === "B") && query.length === 0) {
                  event.preventDefault();
                  onClose();
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  onClose();
                }
              }}
              placeholder="Search relics, stats, factions…"
              aria-label="Search the armory"
              autoFocus
            />
            {query && (
              <button className="shop-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                ×
              </button>
            )}
          </label>

          <div className="shop-wallet">
            <span>Personal gold · +{goldPerSec.toFixed(1)}/s</span>
            <b>{gold}g</b>
          </div>

          {dead && <span className="shop-respawn">Buying while dead</span>}

          <button className="shop-close" onClick={onClose}>
            Close · B
          </button>
        </header>

        {/* Draughts sit above the grid: the cheapest, most repeated purchase
            in the shop, so it should never need a tab or a scroll. */}
        <div className="arm-draughts" aria-label="Draughts">
          <span className="arm-draughts-title">Draughts</span>
          <div className="arm-draughts-row">
            {CONSUMABLES.map((item) => {
              const affordable = gold >= item.cost;
              return (
                <div
                  key={item.id}
                  className="arm-draught"
                  style={{ "--shop-accent": item.accent } as CSSProperties}
                  title={item.description}
                >
                  <img
                    src={shopItemIconUrl(item)}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <span className="arm-draught-copy">
                    <b>{item.name}</b>
                    <small>{item.stats.join(" · ")}</small>
                  </span>
                  <button
                    type="button"
                    className={affordable ? "cta arm-draught-buy" : "ghost arm-draught-buy"}
                    disabled={!affordable}
                    onClick={() => buy(item.id)}
                  >
                    {affordable ? `Drink · ${item.cost}g` : `${item.cost}g`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <LineageBar item={selected} ownedIds={ownedIds} onSelect={setSelectedId} />

        <div className="arm-body">
          <nav className="arm-rail" aria-label="Armory categories">
            <span className="arm-rail-title">Departments</span>
            {CATEGORIES.map((entry) => {
              const count =
                entry === "All"
                  ? SHOP_ITEMS.length
                  : entry === "Recommended"
                    ? RECOMMENDED_ITEMS[entity].length
                    : SHOP_ITEMS.filter((item) => item.category === entry).length;
              return (
                <button
                  key={entry}
                  className={`arm-rail-item ${tab === entry ? "active" : ""}`}
                  onClick={() => setTab(entry)}
                >
                  <span>{entry === "All" ? "All relics" : entry}</span>
                  <i>{count}</i>
                </button>
              );
            })}
            <div className="arm-rail-slots">
              <span>Slots</span>
              <b>
                {ownedIds.length}/{SHOP_ITEM_LIMIT}
              </b>
            </div>
            <p className="arm-rail-hint">
              Gold comes from last hits, kills, camps and towers. Recipes consume their
              ingredients; selling is free of charge.
            </p>
          </nav>

          <section className="arm-grid-wrap" aria-label="Items">
            <div className="arm-grid-head">
              <b>{tab === "All" ? "All items" : tab}</b>
              <small>{CATEGORY_HINTS[tab]}</small>
            </div>
            {results.length === 0 ? (
              <p className="shop-empty">
                Nothing in the armory matches <b>{query}</b>.
              </p>
            ) : (
              <div className="arm-grid" role="list">
                {results.map((item) => {
                  const { isOwned, canBuy } = stateOf(item);
                  return (
                    <button
                      key={item.id}
                      role="listitem"
                      className={`arm-tile ${selectedId === item.id ? "selected" : ""} ${
                        isOwned ? "owned" : ""
                      } ${canBuy ? "affordable" : ""}`}
                      style={{ "--shop-accent": item.accent } as CSSProperties}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="arm-tile-art">
                        <img
                          src={shopItemIconUrl(item)}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        {item.tier === 2 && <i className="arm-tile-tier">II</i>}
                        {isOwned && <i className="arm-tile-owned">✓</i>}
                      </span>
                      <b>{item.name}</b>
                      <small>{item.cost}g</small>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="arm-detail" aria-live="polite">
            {selected ? (
              (() => {
                const { ingredients, missing, isOwned, canBuy, label } = stateOf(selected);
                const ownedEntry = owned.find((entry) => entry.id === selected.id);
                return (
                  <>
                    <div className="arm-detail-head">
                      <span className="arm-detail-art">
                        <img
                          src={shopItemIconUrl(selected)}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      </span>
                      <div>
                        <h3>{selected.name}</h3>
                        <p>{selected.subtitle}</p>
                        <div className="arm-detail-tags">
                          <span>{selected.category}</span>
                          <span>{selected.faction}</span>
                          <span className="tier">Tier {selected.tier === 2 ? "II" : "I"}</span>
                        </div>
                      </div>
                    </div>

                    <p className="arm-detail-copy">{selected.description}</p>

                    <div className="arm-stats">
                      {selected.stats.map((stat) => (
                        <span key={stat}>{stat}</span>
                      ))}
                    </div>

                    <div className="arm-build">
                      <span className="arm-build-label">
                        {ingredients.length > 1 ? "Recipe" : "Build path"}
                      </span>
                      {ingredients.length > 0 ? (
                        <div className={`arm-build-path ${missing.length === 0 ? "owned" : ""}`}>
                          {ingredients.map((id, index) => (
                            <span key={id} className="arm-build-node-wrap">
                              {index > 0 && <i>+</i>}
                              <button
                                type="button"
                                className={`arm-build-node ${
                                  ownedIds.includes(id) ? "owned" : ""
                                }`}
                                onClick={() => setSelectedId(id)}
                              >
                                {SHOP_ITEM_BY_ID[id].name}
                              </button>
                            </span>
                          ))}
                          <i>→</i>
                          <span className="arm-build-node current">{selected.name}</span>
                          <small>
                            {missing.length === 0
                              ? "all ingredients owned"
                              : `missing ${missing.map((id) => SHOP_ITEM_BY_ID[id].name).join(", ")}`}
                          </small>
                        </div>
                      ) : (
                        <p className="arm-build-none">
                          {selected.tier === 2
                            ? "This ascension has no recorded foundation."
                            : "Foundation item. Ascends into a Tier II relic later."}
                        </p>
                      )}
                    </div>

                    <div className="arm-buy">
                      <div>
                        <span className="arm-price">{selected.cost}g</span>
                        <small>
                          {isOwned
                            ? "Already equipped"
                            : canBuy
                              ? ingredients.length > 0
                                ? `Consumes ${ingredients.length} slot${
                                    ingredients.length === 1 ? "" : "s"
                                  } · charges ${selected.cost}g`
                                : `Buy · ${gold - selected.cost}g left`
                              : missing.length > 0
                                ? `Requires ${missing.map((id) => SHOP_ITEM_BY_ID[id].name).join(" + ")}`
                                : "Not enough gold yet"}
                        </small>
                      </div>
                      <button
                        className={canBuy ? "cta arm-buy-btn" : "ghost arm-buy-btn"}
                        disabled={!canBuy}
                        onClick={() => buy(selected.id)}
                      >
                        {label}
                      </button>
                    </div>

                    {ownedEntry && (
                      <div className="arm-sell-row">
                        <span>
                          {ownedEntry.undo
                            ? "Bought moments ago: full refund."
                            : "Sells back at 70 % of its price."}
                        </span>
                        <button
                          className="ghost arm-sell-btn"
                          onClick={() => sell(selected.id)}
                        >
                          {ownedEntry.undo
                            ? `Undo · +${ownedEntry.refund}g`
                            : `Sell · +${ownedEntry.refund}g`}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()
            ) : (
              <p className="shop-empty">Choose an item to inspect it.</p>
            )}
          </aside>
        </div>

        <footer className="shop-foot">
          <span>
            {results.length} of {SHOP_ITEMS.length} relics
            {query ? ` matching “${query}”` : ""}
          </span>
          <span className="shop-note">
            {note ||
              (dead
                ? "You are dead: buying here is safe and the gold is waiting."
                : `Six slots · ${ownedIds.length}/${SHOP_ITEM_LIMIT} equipped`)}
          </span>
        </footer>
      </div>
    </div>
  );
}
