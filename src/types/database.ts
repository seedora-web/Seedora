export type ProductCategory = 'tools' | 'seeds' | 'fertilizers' | 'pesticides';

export type OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'completed' | 'cancelled';

export type DeliveryRegion = 'west_bank' | 'jerusalem' | 'interior';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  price: number;
  stock: number;
  unit: string;
  description: string;
  safety_note: string;
  image_url: string;
  is_active: boolean;
  is_pinned?: boolean;
  pin_order?: number;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  unit_price: number;
  quantity: number;
}

export interface Order {
  id: string;
  order_code: string;
  customer_name: string;
  phone: string;
  region?: DeliveryRegion;
  city: string;
  notes: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  created_at: string;
  order_items?: OrderItem[];
}

export interface ChatSession {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  topic: string;
  unread_by_admin: number;
  last_message_at: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  sender: 'customer' | 'admin';
  body: string;
  created_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}
