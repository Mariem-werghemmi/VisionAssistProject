import client from "./client";

const get = (url, config) => client.get(url, { timeout: 10000, ...config }).then(({ data }) => data);

export const getOverview = (signal) => get("/admin/overview", { signal });
export const listAdminDevices = (signal) => get("/admin/devices", { signal });
export const listAdminUsers = (signal) => get("/admin/users", { signal });
export const listAdminEvents = (params, signal) => get("/admin/events", { params, signal });
export const registerDevice = (payload) => client.post("/admin/devices", payload).then(({ data }) => data);
export const setDeviceActive = (id, isActive) => client.patch(`/admin/devices/${id}`, { is_active: isActive }).then(({ data }) => data);
export const deleteAdminDevice = (id) => client.delete(`/admin/devices/${id}`).then(() => undefined);
