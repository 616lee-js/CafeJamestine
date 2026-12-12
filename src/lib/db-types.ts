// Hand-written row types for the Phase 2 tables. (Supabase CLI type-gen deferred.)

export type BagStatus = "frozen" | "resting" | "active" | "finished";
export const BAG_STATUSES: BagStatus[] = ["frozen", "resting", "active", "finished"];
export type BrewMethodFamily = "filter" | "espresso" | "hybrid";
export type RecipeType = "brewed_coffee" | "specialty_drink";
export type WaterAnchor = "input" | "output";
export type BehaviorFamily = "filter" | "espresso";

export type ReferenceTable =
  | "roasters"
  | "countries"
  | "regions"
  | "producers"
  | "processes"
  | "varietals"
  | "units"
  | "inventory_types"
  | "inventory_brands"
  | "inventory_origins";

export interface ReferenceRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}
export interface RegionRow extends ReferenceRow {
  country_id: string;
}

export interface SeedRow {
  id: string;
  name: string;
  sort_order: number | null;
}

export interface Equipment {
  id: string;
  user_id: string;
  name: string | null;
  category_id: string | null;
  is_workflow_relevant: boolean;
  manufacturer: string | null;
  sub_category: string | null;
  brew_method_family: BrewMethodFamily | null;
  price: number | null;
  acquired_on: string | null;
  image_path: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Coffee {
  id: string;
  user_id: string;
  name: string | null;
  roaster_id: string | null;
  country_id: string | null;
  region_id: string | null;
  producer_id: string | null;
  roast_level_id: string | null;
  flavor_notes: string | null;
  recommended_rest: string | null;
  website_url: string | null;
  image_path: string | null;
  notes: string | null;
  elevation: string | null;
  salinity: string | null;
  humidity: string | null;
  /** Overall enjoyment override: a whole number 0–10 (smallint since 0033). */
  rating_override: number | null;
  created_at: string;
  updated_at: string;
}

export interface CoffeeBag {
  id: string;
  user_id: string;
  coffee_id: string;
  roast_date: string | null;
  price: number | null;
  status: BagStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoffeeBagStatusEvent {
  id: string;
  user_id: string;
  coffee_bag_id: string;
  status: BagStatus;
  changed_at: string;
  created_at: string;
  updated_at: string;
}

export interface BrewMethod {
  id: string;
  name: string;
  slug: string;
  behavior_family: BehaviorFamily;
  default_water_anchor: WaterAnchor;
}

export interface Recipe {
  id: string;
  user_id: string;
  name: string | null;
  recipe_type: RecipeType; // write-once
  is_standard: boolean;
  /** Which linked coffee shows this recipe FIRST. See {@link RecipeCoffee}. */
  is_favorite: boolean;
  brew_method_id: string | null;
  brewer_device_id: string | null;
  grinder_id: string | null;
  grind_setting: string | null;
  dose_grams: number | null;
  water_grams: number | null;
  water_anchor: WaterAnchor | null;
  water_temp_celsius: number | null;
  bloom_grams: number | null;
  bloom_seconds: number | null;
  is_iced: boolean;
  ice_grams: number | null;
  country_id: string | null;
  process_id: string | null;
  roaster_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type SessionStatus = "active" | "complete";

export interface Session {
  id: string;
  user_id: string;
  coffee_bag_id: string | null;
  recipe_breadcrumb_id: string | null;
  recipe_type: RecipeType; // write-once
  status: SessionStatus;
  brewed_at: string | null;
  days_rested_snapshot: number | null;
  brew_method_id: string | null;
  brewer_device_id: string | null;
  grinder_id: string | null;
  grind_setting: string | null;
  dose_grams: number | null;
  water_grams: number | null;
  water_anchor: WaterAnchor | null;
  water_temp_celsius: number | null;
  bloom_grams: number | null;
  bloom_seconds: number | null;
  is_iced: boolean;
  ice_grams: number | null;
  post_brew_total_time: number | null;
  post_brew_notes: string | null;
  next_time_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeStep {
  id: string;
  user_id: string;
  recipe_id: string | null;
  session_id: string | null;
  position: number | null;
  timestamp_seconds: number | null;
  target_weight_grams: number | null;
  flow_rate_ml_s: number | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

// Minimal option shape for equipment pickers (brewer/grinder).
export interface EquipmentOption {
  id: string;
  name: string | null;
}

export interface TastingCategory {
  id: string;
  slug: string;
  display: string;
  guidance: string;
  sort_order: number | null;
  /** Retired categories (clarity, complexity) keep their rows and entries but are not offered. */
  retired: boolean;
}

export interface Tasting {
  id: string;
  user_id: string;
  session_id: string | null;
  /** Overall enjoyment: a whole number 0–10 (smallint since 0033). */
  overall_rating: number | null;
  created_at: string;
  updated_at: string;
}

export interface TastingEntry {
  id: string;
  user_id: string;
  tasting_id: string;
  category_id: string;
  rating: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Recipe <-> coffee, many-to-many: one recipe can serve several coffees, one coffee can have
 * several recipes. Independent of `Recipe.is_standard` — a generalist recipe may be linked to
 * any number of coffees.
 */
export interface RecipeCoffee {
  id: string;
  user_id: string;
  recipe_id: string;
  coffee_id: string;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  id: string;
  user_id: string;
  recipe_id: string | null;
  session_id: string | null;
  name: string | null;
  quantity: number | null;
  unit_id: string | null;
  position: number | null;
  created_at: string;
  updated_at: string;
}

// ---- Inventory (non-coffee: teas, matchas, hojichas, ...) -------------------------------------

export interface InventoryItem {
  id: string;
  user_id: string;
  name: string | null;
  /** The owner's own expanding lists, like roaster/country on a coffee. */
  type_id: string | null;
  brand_id: string | null;
  origin_id: string | null;
  price: number | null;
  purchased_on: string | null;
  best_by: string | null;
  /** Stock is a single flag by design — no amounts. */
  in_stock: boolean;
  image_path: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Order management ----------------------------------------------------------------------

export type MenuItemType = "coffee" | "specialty" | "inventory";
export type OrderStatus = "active" | "cancelled" | "completed";

export interface Profile {
  user_id: string;
  is_admin: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * planned -> active -> ended, with reactivation back to active allowed.
 *
 * `scheduled_at` is an ESTIMATE and never drives this value: a session does not open when its
 * time arrives, nor close when its time lapses. Only an admin action moves it.
 */
export type CafeSessionStatus = "planned" | "active" | "ended";
export const CAFE_SESSION_STATUSES: CafeSessionStatus[] = ["planned", "active", "ended"];

export interface HomeCafeSession {
  id: string;
  user_id: string;
  name: string | null;
  status: CafeSessionStatus;
  /** When the sitting is INTENDED to happen. Planning metadata only — enforces nothing. */
  scheduled_at: string | null;
  /** First activation. Preserved across reactivation. */
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Admin-defined menu grouping. Presentation only — unrelated to item_type. */
export interface MenuSection {
  id: string;
  user_id: string;
  name: string;
  position: number | null;
  created_at: string;
  updated_at: string;
}

export interface MenuItem {
  id: string;
  user_id: string;
  item_type: MenuItemType;
  /** Set iff item_type = "coffee". The order view resolves this coffee's favorite recipe live. */
  coffee_id: string | null;
  /** Set iff item_type = "specialty". */
  recipe_id: string | null;
  /** Set iff item_type = "inventory". */
  inventory_item_id: string | null;
  public_name: string;
  public_description: string | null;
  position: number | null;
  /** Null = uncategorized; renders in the trailing "Everything else" bucket. */
  menu_section_id: string | null;
  /** Presence on the menu IS availability — there is no separate sold-out state. */
  is_on_menu: boolean;
  created_at: string;
  updated_at: string;
}

/** Exactly what public_menu() returns to anonymous visitors — no source ids, no user_id. */
export interface PublicMenuItem {
  id: string;
  item_type: MenuItemType;
  public_name: string;
  public_description: string | null;
  position: number | null;
  /** The section's NAME, not its id — no internal identifier crosses the anon boundary. */
  section_name: string | null;
  section_position: number | null;
}

/**
 * A RECORD of what was ordered. item_name/item_type are snapshotted at insert (a DB trigger), and
 * the source pointers let the order view resolve recipes live — so the menu item itself can be
 * renamed or deleted without touching past orders.
 */
export interface Order {
  id: string;
  home_cafe_session_id: string;
  /** The menu item it was ordered from. Null once that item has been deleted. */
  menu_item_id: string | null;
  item_name: string;
  item_type: MenuItemType;
  coffee_id: string | null;
  recipe_id: string | null;
  inventory_item_id: string | null;
  visitor_name: string | null;
  visitor_note: string | null;
  received_at: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

// ---- Feedback ------------------------------------------------------------------------------

export type FeedbackKind = "bug" | "request";
export const FEEDBACK_KINDS: FeedbackKind[] = ["bug", "request"];
export type FeedbackStatus = "new" | "complete";

// The widget renders on signed-out pages too, so user_id is nullable here (unlike every
// other user table, which is owner-scoped and NOT NULL).
export interface Feedback {
  id: string;
  user_id: string | null;
  kind: FeedbackKind;
  body: string;
  page_path: string | null;
  status: FeedbackStatus;
  created_at: string;
  updated_at: string;
}
