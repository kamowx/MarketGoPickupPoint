import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import PickupBottomnav from "../components/PickupBottomnav";

const USERS_URL = "https://6aedd445a677fe0fc14f8ae2.mockapi.io/users";
const ORDERS_URL = "https://6af02a41b9925b27ce173abb.mockapi.io/orders";

function Pickuporders() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [currentPickup, setCurrentPickup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [receivingId, setReceivingId] = useState(null);

  const getOrders = async () => {
    try {
      const uid = localStorage.getItem("uid")?.replaceAll('"', "");

      if (!uid) {
        navigate("/pickupsignin");
        return;
      }

      const usersResponse = await axios.get(USERS_URL);

      const pickup = usersResponse.data.find(
        (item) => String(item.uid).replaceAll('"', "") === String(uid),
      );

      if (!pickup || pickup.role !== "pickuppoint") {
        navigate("/pickupsignin");
        return;
      }

      setCurrentPickup(pickup);

      const ordersResponse = await axios.get(ORDERS_URL);

      const pickupOrders = ordersResponse.data.filter((order) => {
        const correctPickup = String(order.pickupId) === String(pickup.id);

        if (!correctPickup) return false;

        // Новый формат с storeOrders
        if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
          return order.storeOrders.some(
            (item) => item.orderstatus === "Ожидание пункта передачи",
          );
        }

        // Старый формат
        return order.orderstatus === "Ожидание пункта передачи";
      });

      pickupOrders.sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      );

      setOrders(pickupOrders);
    } catch (error) {
      console.log("Ошибка загрузки заказов пункта:", error);
      alert("Не удалось загрузить заказы");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getOrders();
  }, []);

  const formatPrice = (price) => Number(price || 0).toLocaleString("ru-RU");

  const formatDate = (date) => {
    if (!date) return "—";

    return new Date(date).toLocaleDateString("ru-RU");
  };

  const receiveOrder = async (order) => {
    if (receivingId) return;

    try {
      setReceivingId(order.id);

      const response = await axios.get(`${ORDERS_URL}/${order.id}`);

      const latestOrder = response.data;

      if (String(latestOrder.pickupId) !== String(currentPickup?.id)) {
        alert("Этот заказ не принадлежит вашему пункту передачи");
        return;
      }

      let updatedOrder;

      if (
        Array.isArray(latestOrder.storeOrders) &&
        latestOrder.storeOrders.length > 0
      ) {
        const updatedStoreOrders = latestOrder.storeOrders.map((item) => {
          if (item.orderstatus === "Ожидание пункта передачи") {
            return {
              ...item,
              orderstatus: "В пункте передачи",
            };
          }

          return item;
        });

        updatedOrder = {
          ...latestOrder,
          storeOrders: updatedStoreOrders,
          orderstatus: "В пункте передачи",
        };
      } else {
        if (latestOrder.orderstatus !== "Ожидание пункта передачи") {
          alert("Этот заказ уже обработан");
          return;
        }

        updatedOrder = {
          ...latestOrder,
          orderstatus: "В пункте передачи",
        };
      }

      await axios.put(`${ORDERS_URL}/${order.id}`, updatedOrder);

      setOrders((prev) =>
        prev.filter((item) => String(item.id) !== String(order.id)),
      );

      alert("Заказ принят пунктом передачи!");
    } catch (error) {
      console.log("Ошибка получения заказа:", error);
      alert("Не удалось принять заказ");
    } finally {
      setReceivingId(null);
    }
  };

  const getProducts = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.flatMap((item) => item.products || []);
    }

    return order.products || [];
  };

  const getStoreOrders = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.filter(
        (item) => item.orderstatus === "Ожидание пункта передачи",
      );
    }

    return [];
  };

  return (
    <div className="pickup-orders-page">
      <PickupBottomnav />

      <div className="pickup-orders-container">
        <div className="pickup-orders-header">
          <div>
            <span>КАБИНЕТ ПУНКТА ПЕРЕДАЧИ</span>
            <h1>Заказы</h1>
            <p>Заказы, которые необходимо принять в вашем пункте передачи</p>
          </div>

          <div className="pickup-orders-count">
            <i className="fa-solid fa-box"></i>

            <div>
              <strong>{orders.length}</strong>
              <span>Новых заказов</span>
            </div>
          </div>
        </div>

        <div className="pickup-orders-list">
          {loading ? (
            <p>Загрузка заказов...</p>
          ) : orders.length === 0 ? (
            <div className="pickup-order-card">
              <div className="pickup-orders-empty">
                <i className="fa-solid fa-box-open"></i>
                <h3>Пока нет новых заказов</h3>
                <p>
                  Заказы, направленные в ваш пункт передачи, появятся здесь.
                </p>
              </div>
            </div>
          ) : (
            orders.map((order) => {
              const products = getProducts(order);
              const storeOrders = getStoreOrders(order);

              const totalQuantity = products.reduce(
                (sum, product) => sum + Number(product.quantity || 1),
                0,
              );

              const totalWeight =
                storeOrders.length > 0
                  ? storeOrders.reduce(
                      (sum, item) => sum + Number(item.allweight || 0),
                      0,
                    )
                  : Number(order.allweight || 0);

              const buyerName =
                `${order.firstname || ""} ${order.lastname || ""}`.trim();

              return (
                <div className="pickup-order-card" key={order.id}>
                  <div className="pickup-order-top">
                    <div className="pickup-order-store">
                      <div className="pickup-order-store-icon">
                        <i className="fa-solid fa-store"></i>
                      </div>

                      <div>
                        <span>ЗАКАЗ МАГАЗИНА</span>
                        <h3>
                          {storeOrders.length > 0
                            ? storeOrders
                                .map((item) => item.namecompany || "Магазин")
                                .join(", ")
                            : order.namecompany || "Магазин"}
                        </h3>
                      </div>
                    </div>

                    <span className="pickup-order-status">
                      Ожидает получения
                    </span>
                  </div>

                  <div className="pickup-order-number">
                    Заказ № MG-{order.id}
                    <span>{formatDate(order.createdAt)}</span>
                  </div>

                  <div className="pickup-order-products">
                    <div>
                      <i className="fa-solid fa-box"></i>
                      <span>Количество товаров</span>
                      <strong>{totalQuantity} продуктов</strong>
                    </div>

                    <div>
                      <i className="fa-solid fa-weight-hanging"></i>
                      <span>Общий вес</span>
                      <strong>{totalWeight} кг</strong>
                    </div>
                  </div>

                  <div className="pickup-order-divider"></div>

                  <div className="pickup-order-info-title">
                    <i className="fa-solid fa-user"></i>
                    Информация о покупателе
                  </div>

                  <div className="pickup-order-info">
                    <div>
                      <span>Имя покупателя</span>
                      <strong>{buyerName || "—"}</strong>
                    </div>

                    <div>
                      <span>Номер телефона</span>
                      <strong>{order.numberphone || "—"}</strong>
                    </div>

                    <div className="pickup-order-full">
                      <span>Адрес покупателя</span>
                      <strong>{order.adres || "—"}</strong>
                    </div>
                  </div>

                  <div className="pickup-order-divider"></div>

                  <div className="pickup-order-info-title">
                    <i className="fa-solid fa-box-open"></i>
                    Товары в заказе
                  </div>

                  <div className="pickup-order-products-list">
                    {products.map((product, index) => (
                      <div
                        className="pickup-order-product-item"
                        key={product.id || index}
                      >
                        <img
                          src={product.avatar}
                          alt={product.name || "Товар"}
                        />

                        <div>
                          <strong>{product.name || "Без названия"}</strong>

                          <span>
                            {product.quantity || 1} шт. ·{" "}
                            {Number(product.weight || 0)} кг
                          </span>
                        </div>

                        <strong>
                          {formatPrice(
                            Number(product.price || 0) *
                              Number(product.quantity || 1),
                          )}{" "}
                          сом
                        </strong>
                      </div>
                    ))}
                  </div>

                  <button
                    className="pickup-order-button"
                    onClick={() => receiveOrder(order)}
                    disabled={receivingId === order.id}
                  >
                    <i className="fa-solid fa-box-open"></i>

                    {receivingId === order.id
                      ? "Получение..."
                      : "Получить заказ"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default Pickuporders;
