import { Route, Routes } from "react-router-dom";
import { RequireAuth } from "./components/Layout";
import Checkout, { CartPage } from "./pages/Checkout";
import Discover from "./pages/Discover";
import Genie from "./pages/Genie";
import Landing from "./pages/Landing";
import { Login, Signup } from "./pages/Auth";
import { OrderTracking, OrdersList } from "./pages/Orders";
import Profile from "./pages/Profile";
import RestaurantDetail from "./pages/RestaurantDetail";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} /><Route path="/login" element={<Login />} /><Route path="/signup" element={<Signup />} />
      <Route element={<RequireAuth />}>
        <Route path="/genie" element={<Genie />} /><Route path="/discover" element={<Discover />} /><Route path="/restaurants/:id" element={<RestaurantDetail />} />
        <Route path="/cart" element={<CartPage />} /><Route path="/checkout" element={<Checkout />} /><Route path="/orders" element={<OrdersList />} /><Route path="/orders/:id" element={<OrderTracking />} /><Route path="/profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<div className="grid min-h-screen place-items-center text-center"><div><h1 className="text-4xl font-bold">404</h1><a className="text-ember-600" href="/">Back home</a></div></div>} />
    </Routes>
  );
}
