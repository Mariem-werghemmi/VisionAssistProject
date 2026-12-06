import client from "./client";

export const listDevices = (signal) => client.get("/devices", { signal, timeout: 10000 }).then(({ data }) => data);
export const claimDevice = (payload) => client.post("/devices/claim", payload).then(({ data }) => data);
export const updateDevice = (id, payload) => client.patch(`/devices/${id}`, payload).then(({ data }) => data);
export const saveSafetyZone = (id, payload) => client.put(`/devices/${id}/safety-zone`, payload).then(({ data }) => data);
export const deleteSafetyZone = (id) => client.delete(`/devices/${id}/safety-zone`);
export const issuePhoneToken = (id) => client.post(`/devices/${id}/phone-token`).then(({ data }) => data);
export const revokePhoneToken = (id) => client.delete(`/devices/${id}/phone-token`);

export async function getDeviceDetails(id, hours, signal) {
  const config = { signal, timeout: 10000 };
  const [positions, events, zone] = await Promise.all([
    client.get(`/devices/${id}/positions`, { ...config, params: { hours } }),
    client.get(`/devices/${id}/events`, config),
    client.get(`/devices/${id}/safety-zone`, config),
  ]);
  return { id, hours, positions: positions.data, events: events.data, zone: zone.data };
}
