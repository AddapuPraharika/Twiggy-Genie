export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export interface Profile { diet: Diet; allergens: string[]; city: string; budget: number | null }
export interface Address { id: string; label: string; line1: string; city: string; lat: number; lng: number }
export interface User { id: string; email: string | null; name: string; is_eval: boolean; profile: Profile; address: Address | null }
export interface Dish { id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number; eta_minutes: number }
export interface Restaurant { id: string; name: string; city: string; cuisine: string; description: string; description_flagged: boolean; rating: number; price_band: number; is_open: boolean; open_hours: string; distance_km: number; travel_minutes: number; eta_minutes: number }
export interface RestaurantMatch extends Restaurant { matching_dish_count: number; matching_dishes: Dish[] }
export interface SearchResult { count: number; restaurants: RestaurantMatch[]; applied_filters: Record<string, unknown> }
export interface Menu { restaurant: Restaurant; accepting_orders: boolean; dishes: Dish[]; excluded_count: number; excluded_examples: { name: string; reasons: string[] }[] }
export interface CartItem { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string; spice_level: number; allergens: string[] }
export interface Cart { restaurant_id: string | null; restaurant_name: string | null; items: CartItem[]; item_count: number; total: number; budget: number | null; over_budget: boolean; version: number }
export interface LineItem { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }
export interface Preview { confirmation_id: string; expires_at: string; expires_in_seconds: number; restaurant_id: string; restaurant_name: string; items: LineItem[]; total: number; eta_minutes: number; delivery_address: string; requires_extra_confirmation: boolean; message: string }
export interface Order { order_id: string; status: OrderStatus; restaurant_id: string; restaurant_name: string; items: LineItem[]; total: number; eta_minutes: number; eta_remaining_minutes: number; placed_at: string; delivery_address: string; timeline: { status: string; at: string }[]; cancellable: boolean }
export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

export interface ToolCall { id: string; name: string; args: Record<string, unknown>; status: "running" | "ok" | "refused"; summary?: string }
export type Card =
  | { kind: "restaurants"; data: RestaurantMatch[] }
  | { kind: "dishes"; restaurant: Restaurant; data: Dish[] }
  | { kind: "cart"; data: Cart }
  | { kind: "preview"; data: Preview }
  | { kind: "order"; data: Order };
export interface ChatMessage { id: string; role: "user" | "assistant"; text: string; tools: ToolCall[]; cards: Card[]; streaming?: boolean; error?: string }
export type AgentEvent =
  | { type: "thread"; thread_id: string }
  | { type: "token"; text: string }
  | { type: "tool_start"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_end"; id: string; name: string; ok: boolean; summary: string; data: any }
  | { type: "error"; code: string; message: string }
  | { type: "done"; usage: Record<string, number>; gate: { pending_id?: string | null; stage?: number; requires_extra?: boolean } };
