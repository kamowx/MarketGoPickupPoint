import { useState, useEffect } from "react";
import axios from "axios";
import PickupBottomnav from "../components/PickupBottomnav";

const USERS_URL = "https://6aedd445a677fe0fc14f8ae2.mockapi.io/users";
const ORDERS_URL = "https://6af02a41b9925b27ce173abb.mockapi.io/orders";

function Pickuppoint() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Ожидают получения");

  const [orders, setOrders] = useState([]);
  const [buyers, setBuyers] = useState({});
  const [currentPickup, setCurrentPickup] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [loading, setLoading] = useState(true);
  const [callingId, setCallingId] = useState(null);
  const [confirmingReturnId, setConfirmingReturnId] = useState(null);

  const getBuyerId = (order) => order.buyerid || order.buyerId || order.userId;

  // Загружаем пункт передачи, покупателей и заказы
  const getOrders = async () => {
    try {
      const uid = localStorage.getItem("uid")?.replaceAll('"', "");

      if (!uid) {
        window.location.href = "/pickupsignin";
        return;
      }

      const usersResponse = await axios.get(USERS_URL);
      const allUsers = usersResponse.data;

      const pickup = allUsers.find(
        (item) => String(item.uid).replaceAll('"', "") === String(uid),
      );

      if (!pickup || pickup.role !== "pickuppoint") {
        window.location.href = "/pickupsignin";
        return;
      }

      setCurrentPickup(pickup);

      const ordersResponse = await axios.get(ORDERS_URL);

      // Загружаем обычные заказы и возвраты выбранного пункта
      const pickupOrders = ordersResponse.data.filter(
        (order) =>
          String(order.pickupId) === String(pickup.id) ||
          String(order.returnPickupId) === String(pickup.id),
      );

      pickupOrders.sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      );

      const buyersMap = {};

      pickupOrders.forEach((order) => {
        const buyerId = getBuyerId(order);

        const buyer = allUsers.find(
          (user) => String(user.id) === String(buyerId),
        );

        if (buyer) {
          buyersMap[buyerId] = buyer;
        }
      });

      setBuyers(buyersMap);
      setOrders(pickupOrders);
    } catch (error) {
      console.log("Ошибка загрузки заказов:", error);
      alert("Не удалось загрузить заказы");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getOrders();
  }, []);

  const getStatuses = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.map(
        (item) => item.orderstatus || order.orderstatus,
      );
    }

    return [order.orderstatus];
  };

  // Проверяем, является ли заказ возвратом
  const isReturn = (order) =>
    String(order.returnPickupId) === String(currentPickup?.id) &&
    ["Ожидание возврата", "Возврат оформлен"].includes(order.orderstatus);

  // Заказы, которые находятся в пункте передачи или ожидают курьера
  const isWaiting = (order) => {
    if (isReturn(order)) return false;

    return getStatuses(order).some((status) =>
      ["В пункте передачи", "Ожидание курьера"].includes(status),
    );
  };

  // Завершённые обычные заказы и подтверждённые возвраты
  const isCompleted = (order) =>
    [
      "Получено",
      "Завершен",
      "Завершено",
      "Возврат завершён",
      "Возврат завершен",
    ].includes(order.orderstatus);

  const getProducts = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.flatMap((item) => item.products || []);
    }

    return order.products || [];
  };

  const getStoreName = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return (
        [
          ...new Set(
            order.storeOrders.map((item) => item.namecompany).filter(Boolean),
          ),
        ].join(", ") || "Магазин"
      );
    }

    return order.namecompany || "Магазин";
  };

  const isDelivery = (order) => {
    if (order.statusdostavka) {
      return order.statusdostavka === "Доставка";
    }

    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.some(
        (item) => item.statusdostavka === "Доставка",
      );
    }

    return false;
  };

  const getOrderStatus = (order) => {
    if (isReturn(order)) {
      return "Ожидание возврата";
    }

    const statuses = getStatuses(order);

    if (statuses.includes("Ожидание курьера")) {
      return "Ожидание курьера";
    }

    if (statuses.includes("В пункте передачи")) {
      return "В пункте передачи";
    }

    if (isCompleted(order)) {
      return order.orderstatus;
    }

    return order.orderstatus || "—";
  };

  const formatDate = (date) => {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("ru-RU");
  };

  const getTotalQuantity = (order) =>
    getProducts(order).reduce(
      (sum, product) => sum + Number(product.quantity || 1),
      0,
    );

  const getTotalWeight = (order) => {
    if (Array.isArray(order.storeOrders) && order.storeOrders.length > 0) {
      return order.storeOrders.reduce(
        (sum, item) => sum + Number(item.allweight || 0),
        0,
      );
    }

    return Number(
      order.allweight ||
        getProducts(order).reduce(
          (sum, product) =>
            sum + Number(product.weight || 0) * Number(product.quantity || 1),
          0,
        ),
    );
  };

  // Вызов курьера
  const callCourier = async (order) => {
    if (callingId) return;

    if (!isDelivery(order)) {
      alert("Для этого заказа выбран самовывоз");
      return;
    }

    if (getOrderStatus(order) !== "В пункте передачи") {
      alert("Курьер уже вызван или заказ обработан");
      return;
    }

    try {
      setCallingId(order.id);

      const latestResponse = await axios.get(`${ORDERS_URL}/${order.id}`);
      const latestOrder = latestResponse.data;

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
          if (item.orderstatus === "В пункте передачи") {
            return {
              ...item,
              orderstatus: "Ожидание курьера",
            };
          }

          return item;
        });

        updatedOrder = {
          ...latestOrder,
          storeOrders: updatedStoreOrders,
          orderstatus: "Ожидание курьера",
        };
      } else {
        if (latestOrder.orderstatus !== "В пункте передачи") {
          alert("Этот заказ уже обработан");
          return;
        }

        updatedOrder = {
          ...latestOrder,
          orderstatus: "Ожидание курьера",
        };
      }

      await axios.put(`${ORDERS_URL}/${order.id}`, updatedOrder);

      setOrders((prev) =>
        prev.map((item) =>
          String(item.id) === String(order.id) ? updatedOrder : item,
        ),
      );

      setSelectedOrder(updatedOrder);

      alert("Заказ отправлен на поиск курьера!");
    } catch (error) {
      console.log("Ошибка вызова курьера:", error);
      alert("Не удалось вызвать курьера");
    } finally {
      setCallingId(null);
    }
  };

  // Отдать заказ покупателю (самовывоз)
  const giveOrderToBuyer = async (order) => {
    try {
      const latestResponse = await axios.get(`${ORDERS_URL}/${order.id}`);
      const latestOrder = latestResponse.data;

      if (String(latestOrder.pickupId) !== String(currentPickup?.id)) {
        alert("Этот заказ не принадлежит вашему пункту передачи");
        return;
      }

      if (isDelivery(latestOrder)) {
        alert("Этот заказ предназначен для доставки");
        return;
      }

      if (latestOrder.orderstatus !== "В пункте передачи") {
        alert("Этот заказ уже обработан");
        return;
      }

      let updatedOrder;

      if (
        Array.isArray(latestOrder.storeOrders) &&
        latestOrder.storeOrders.length > 0
      ) {
        updatedOrder = {
          ...latestOrder,
          storeOrders: latestOrder.storeOrders.map((item) => ({
            ...item,
            orderstatus: "Получено",
          })),
          orderstatus: "Получено",
        };
      } else {
        updatedOrder = {
          ...latestOrder,
          orderstatus: "Получено",
        };
      }

      await axios.put(`${ORDERS_URL}/${order.id}`, updatedOrder);

      setOrders((prev) =>
        prev.map((item) =>
          String(item.id) === String(order.id) ? updatedOrder : item,
        ),
      );

      setSelectedOrder(updatedOrder);

      alert("Заказ успешно отдан покупателю!");
    } catch (error) {
      console.log("Ошибка выдачи заказа:", error);
      alert("Не удалось отдать заказ покупателю");
    }
  };

  // Подтвердить физическое получение возвращённого товара
  const confirmReturn = async (order) => {
    if (confirmingReturnId) return;

    try {
      setConfirmingReturnId(order.id);

      const latestResponse = await axios.get(`${ORDERS_URL}/${order.id}`);
      const latestOrder = latestResponse.data;

      if (String(latestOrder.returnPickupId) !== String(currentPickup?.id)) {
        alert("Этот возврат не принадлежит вашему пункту передачи");
        return;
      }

      if (
        !["Ожидание возврата", "Возврат оформлен"].includes(
          latestOrder.orderstatus,
        )
      ) {
        alert("Этот возврат уже обработан");
        return;
      }

      if (latestOrder.returnPaymentStatus !== "paid") {
        alert("Возврат денег ещё не подтверждён в системе");
        return;
      }

      const completedOrder = {
        ...latestOrder,
        orderstatus: "Возврат завершён",
        returnStatus: "Завершён",
        returnConfirmedAt: new Date().toISOString(),
        returnConfirmedBy: String(currentPickup.id),
      };

      if (
        Array.isArray(latestOrder.storeOrders) &&
        latestOrder.storeOrders.length > 0
      ) {
        completedOrder.storeOrders = latestOrder.storeOrders.map((store) => ({
          ...store,
          orderstatus: "Возврат завершён",
        }));
      }

      await axios.put(`${ORDERS_URL}/${order.id}`, completedOrder);

      setOrders((prev) =>
        prev.map((item) =>
          String(item.id) === String(order.id) ? completedOrder : item,
        ),
      );

      setSelectedOrder(completedOrder);

      alert("Возврат товара успешно подтверждён!");
    } catch (error) {
      console.log("Ошибка подтверждения возврата:", error);
      alert("Не удалось подтвердить возврат");
    } finally {
      setConfirmingReturnId(null);
    }
  };

  const selectedBuyer = selectedOrder
    ? buyers[getBuyerId(selectedOrder)]
    : null;

  // Поиск и фильтрация
  const filteredOrders = orders.filter((item) => {
    const buyerId = String(getBuyerId(item) || "");
    const buyer = buyers[buyerId];

    const buyerName = buyer
      ? `${buyer.firstname || ""} ${buyer.lastname || ""}`
      : `${item.firstname || ""} ${item.lastname || ""}`;

    const buyerPhone = buyer?.numberphone || item.numberphone || "";

    const searchValue = search.toLowerCase().replace("mg-", "").trim();

    const matchesSearch =
      buyerId.toLowerCase().includes(searchValue) ||
      buyerName.toLowerCase().includes(searchValue) ||
      String(buyerPhone).toLowerCase().includes(searchValue);

    let matchesCategory = false;

    if (category === "Ожидают получения") {
      matchesCategory = isWaiting(item);
    } else if (category === "Завершено") {
      matchesCategory = isCompleted(item);
    } else if (category === "Возвраты") {
      matchesCategory = isReturn(item);
    }

    return matchesSearch && matchesCategory;
  });

  const waitingCount = orders.filter(isWaiting).length;
  const completedCount = orders.filter(isCompleted).length;
  const returnsCount = orders.filter(isReturn).length;

  return (
    <div className="pickup-home-page">
      <PickupBottomnav />

      <div className="pickup-home-container">
        <div className="pickup-home-header">
          <div>
            <span>КАБИНЕТ ПУНКТА ПЕРЕДАЧИ</span>
            <h1>Главная</h1>
            <p>Управление заказами вашего пункта передачи</p>
          </div>

          <div className="pickup-home-header-icon">
            <i className="fa-solid fa-boxes-stacked"></i>
          </div>
        </div>

        <div className="pickup-home-stats">
          <div className="pickup-home-stat-card">
            <div className="pickup-home-stat-icon orange">
              <i className="fa-solid fa-box"></i>
            </div>

            <div>
              <span>Ожидают получения</span>
              <h2>{waitingCount}</h2>
            </div>
          </div>

          <div className="pickup-home-stat-card">
            <div className="pickup-home-stat-icon green">
              <i className="fa-solid fa-check"></i>
            </div>

            <div>
              <span>Завершено</span>
              <h2>{completedCount}</h2>
            </div>
          </div>

          <div className="pickup-home-stat-card">
            <div className="pickup-home-stat-icon black">
              <i className="fa-solid fa-boxes-stacked"></i>
            </div>

            <div>
              <span>Всего заказов</span>
              <h2>{orders.length}</h2>
            </div>
          </div>

          <div className="pickup-home-stat-card">
            <div className="pickup-home-stat-icon orange">
              <i className="fa-solid fa-rotate-left"></i>
            </div>

            <div>
              <span>Возвраты</span>
              <h2>{returnsCount}</h2>
            </div>
          </div>
        </div>

        <div className="pickup-home-orders-section">
          <div className="pickup-home-orders-heading">
            <div>
              <h2>Все заказы</h2>
              <p>Найти и управлять заказами</p>
            </div>

            <span className="pickup-home-total">
              {filteredOrders.length} заказа
            </span>
          </div>

          <div className="pickup-home-search">
            <i className="fa-solid fa-magnifying-glass"></i>

            <input
              type="text"
              placeholder="ID покупателя, имя или телефон"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="pickup-home-filters">
            <button
              className={category === "Ожидают получения" ? "active" : ""}
              onClick={() => setCategory("Ожидают получения")}
            >
              <i className="fa-solid fa-clock"></i>
              Ожидают получения
            </button>

            <button
              className={category === "Завершено" ? "active" : ""}
              onClick={() => setCategory("Завершено")}
            >
              <i className="fa-solid fa-circle-check"></i>
              Завершено
            </button>

            <button
              className={category === "Возвраты" ? "active" : ""}
              onClick={() => setCategory("Возвраты")}
            >
              <i className="fa-solid fa-rotate-left"></i>
              Возвраты ({returnsCount})
            </button>
          </div>

          <div className="pickup-home-orders-list">
            {loading ? (
              <div className="pickup-home-empty">
                <h3>Загрузка заказов...</h3>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="pickup-home-empty">
                <i className="fa-solid fa-box-open"></i>
                <h3>Заказы не найдены</h3>
                <p>Попробуйте изменить поиск или фильтр</p>
              </div>
            ) : (
              filteredOrders.map((item) => {
                const products = getProducts(item);
                const firstProduct = products[0];
                const waiting = isWaiting(item);
                const returning = isReturn(item);

                const buyer = buyers[getBuyerId(item)];

                const buyerName = buyer
                  ? `${buyer.firstname || ""} ${buyer.lastname || ""}`.trim()
                  : `${item.firstname || ""} ${item.lastname || ""}`.trim();

                return (
                  <div className="pickup-home-order-card" key={item.id}>
                    <div className="pickup-home-order-top">
                      <div className="pickup-home-order-number">
                        <span>НОМЕР ПОКУПАТЕЛЯ</span>
                        <h3>MG-{getBuyerId(item) || "—"}</h3>
                      </div>

                      <span
                        className={
                          returning
                            ? "pickup-home-order-status waiting"
                            : waiting
                              ? "pickup-home-order-status waiting"
                              : "pickup-home-order-status completed"
                        }
                      >
                        {getOrderStatus(item)}
                      </span>
                    </div>

                    <div className="pickup-home-store">
                      {firstProduct?.avatar ? (
                        <img src={firstProduct.avatar} alt="Товар" />
                      ) : (
                        <div className="pickup-home-header-icon">
                          <i className="fa-solid fa-store"></i>
                        </div>
                      )}

                      <div>
                        <span>МАГАЗИН</span>
                        <h3>{getStoreName(item)}</h3>
                      </div>
                    </div>

                    <div className="pickup-home-order-details">
                      <div>
                        <i className="fa-solid fa-box"></i>
                        <span>Товары</span>
                        <strong>{getTotalQuantity(item)} шт.</strong>
                      </div>

                      <div>
                        <i className="fa-solid fa-weight-hanging"></i>
                        <span>Общий вес</span>
                        <strong>{getTotalWeight(item)} кг</strong>
                      </div>

                      <div>
                        <i className="fa-solid fa-calendar"></i>
                        <span>Дата</span>
                        <strong>{formatDate(item.createdAt)}</strong>
                      </div>
                    </div>

                    <div className="pickup-home-customer">
                      <h4>
                        <i className="fa-solid fa-user"></i>
                        Покупатель
                      </h4>

                      <div className="pickup-home-customer-info">
                        <div>
                          <span>Имя</span>
                          <strong>{buyerName || "—"}</strong>
                        </div>

                        <div>
                          <span>Телефон</span>
                          <strong>
                            {buyer?.numberphone || item.numberphone || "—"}
                          </strong>
                        </div>

                        <div className="pickup-home-customer-address">
                          <span>Адрес покупателя</span>
                          <strong>{buyer?.adres || "—"}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="pickup-home-order-actions">
                      <button
                        className="pickup-home-details-button"
                        onClick={() => setSelectedOrder(item)}
                      >
                        <i className="fa-solid fa-eye"></i>
                        Подробнее
                      </button>

                      <span className="pickup-home-pickup-label">
                        {returning ? (
                          <>
                            <i className="fa-solid fa-rotate-left"></i>
                            Возврат товара
                          </>
                        ) : isDelivery(item) ? (
                          <>
                            <i className="fa-solid fa-truck-fast"></i>
                            Доставка
                          </>
                        ) : (
                          <>
                            <i className="fa-solid fa-person-walking"></i>
                            Самовывоз
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* МОДАЛЬНОЕ ОКНО */}
      {selectedOrder && (
        <div
          className="pickup-order-modal-overlay"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="pickup-order-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pickup-order-modal-header">
              <div>
                <span>ИНФОРМАЦИЯ О ЗАКАЗЕ</span>
                <h2>MG-{getBuyerId(selectedOrder) || "—"}</h2>
              </div>

              <button
                className="pickup-order-modal-close"
                onClick={() => setSelectedOrder(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="pickup-order-modal-body">
              <div className="pickup-order-modal-status">
                <span>Статус заказа</span>
                <strong>{getOrderStatus(selectedOrder)}</strong>
              </div>

              <div className="pickup-order-modal-section">
                <h3>
                  <i className="fa-solid fa-store"></i>
                  Информация о магазине
                </h3>

                <p>{getStoreName(selectedOrder)}</p>
              </div>

              <div className="pickup-order-modal-section">
                <h3>
                  <i className="fa-solid fa-box"></i>
                  Товары
                </h3>

                {getProducts(selectedOrder).map((product, index) => (
                  <div
                    className="pickup-order-modal-product"
                    key={product.id || index}
                  >
                    {product.avatar && (
                      <img src={product.avatar} alt={product.name} />
                    )}

                    <div>
                      <strong>
                        {product.name || product.title || "Товар"}
                      </strong>
                      <span>Количество: {product.quantity || 1} шт.</span>
                    </div>
                  </div>
                ))}

                <div className="pickup-order-modal-total">
                  <span>Общее количество</span>
                  <strong>{getTotalQuantity(selectedOrder)} шт.</strong>
                </div>

                <div className="pickup-order-modal-total">
                  <span>Общий вес</span>
                  <strong>{getTotalWeight(selectedOrder)} кг</strong>
                </div>
              </div>

              <div className="pickup-order-modal-section">
                <h3>
                  <i className="fa-solid fa-user"></i>
                  Информация о покупателе
                </h3>

                <div className="pickup-order-modal-info">
                  <span>ID покупателя</span>
                  <strong>MG-{getBuyerId(selectedOrder) || "—"}</strong>
                </div>

                <div className="pickup-order-modal-info">
                  <span>Имя</span>
                  <strong>
                    {selectedBuyer
                      ? `${selectedBuyer.firstname || ""} ${selectedBuyer.lastname || ""}`.trim()
                      : `${selectedOrder.firstname || ""} ${selectedOrder.lastname || ""}`.trim() ||
                        "—"}
                  </strong>
                </div>

                <div className="pickup-order-modal-info">
                  <span>Телефон</span>
                  <strong>
                    {selectedBuyer?.numberphone ||
                      selectedOrder.numberphone ||
                      "—"}
                  </strong>
                </div>

                <div className="pickup-order-modal-info">
                  <span>Адрес покупателя</span>
                  <strong>{selectedBuyer?.adres || "—"}</strong>
                </div>
              </div>

              <div className="pickup-order-modal-section">
                <h3>
                  <i className="fa-solid fa-truck-fast"></i>
                  Получение заказа
                </h3>

                <div className="pickup-order-modal-info">
                  <span>Способ получения</span>
                  <strong>
                    {isReturn(selectedOrder)
                      ? "Возврат товара"
                      : isDelivery(selectedOrder)
                        ? "Доставка"
                        : "Самовывоз"}
                  </strong>
                </div>

                <div className="pickup-order-modal-info">
                  <span>Адрес пункта передачи</span>
                  <strong>
                    {isReturn(selectedOrder)
                      ? selectedOrder.returnPickupAddress ||
                        currentPickup?.adres ||
                        "—"
                      : currentPickup?.adres || "—"}
                  </strong>
                </div>

                <div className="pickup-order-modal-info">
                  <span>Дата заказа</span>
                  <strong>{formatDate(selectedOrder.createdAt)}</strong>
                </div>

                {isReturn(selectedOrder) && (
                  <>
                    <div className="pickup-order-modal-info">
                      <span>Возвращено покупателю</span>
                      <strong>
                        {Number(selectedOrder.returnAmount || 0).toLocaleString(
                          "ru-RU",
                        )}{" "}
                        сом
                      </strong>
                    </div>

                    <div className="pickup-order-modal-message">
                      <i className="fa-solid fa-circle-info"></i>
                      Покупателю деньги уже возвращены. Проверьте товар и
                      подтвердите его фактическое получение.
                    </div>
                  </>
                )}
              </div>

              {isReturn(selectedOrder) && (
                <button
                  className="pickup-home-courier-button"
                  onClick={() => confirmReturn(selectedOrder)}
                  disabled={confirmingReturnId === selectedOrder.id}
                >
                  <i className="fa-solid fa-circle-check"></i>
                  {confirmingReturnId === selectedOrder.id
                    ? "Подтверждение..."
                    : "Подтвердить получение возврата"}
                </button>
              )}

              {getOrderStatus(selectedOrder) === "В пункте передачи" &&
                isDelivery(selectedOrder) && (
                  <button
                    className="pickup-home-courier-button"
                    onClick={() => callCourier(selectedOrder)}
                    disabled={callingId === selectedOrder.id}
                  >
                    <i className="fa-solid fa-truck-fast"></i>

                    {callingId === selectedOrder.id
                      ? "Отправка..."
                      : "Вызвать курьера"}
                  </button>
                )}

              {getOrderStatus(selectedOrder) === "В пункте передачи" &&
                !isDelivery(selectedOrder) && (
                  <button
                    className="pickup-home-courier-button"
                    onClick={() => giveOrderToBuyer(selectedOrder)}
                  >
                    <i className="fa-solid fa-box-open"></i>
                    Отдать покупателю
                  </button>
                )}

              {getOrderStatus(selectedOrder) === "Ожидание курьера" && (
                <div className="pickup-order-modal-message">
                  <i className="fa-solid fa-clock"></i>
                  Курьер вызван. Ожидайте его прибытия.
                </div>
              )}

              {!isReturn(selectedOrder) && !isDelivery(selectedOrder) && (
                <div className="pickup-order-modal-message">
                  <i className="fa-solid fa-person-walking"></i>
                  Покупатель выбрал самовывоз.
                </div>
              )}

              {selectedOrder.orderstatus === "Возврат завершён" && (
                <div className="pickup-order-modal-message">
                  <i className="fa-solid fa-circle-check"></i>
                  Возврат товара подтверждён.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Pickuppoint;
