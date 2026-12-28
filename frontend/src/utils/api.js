import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000
})

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('kabarman_admin_token') || localStorage.getItem('kabarman_token')
  if (token) cfg.headers.Authorization = `Bearer ${token}`
  return cfg
})

export const catalogApi = {
  getProviders:         (params)   => api.get('/providers', { params }),
  getCategories:        ()         => api.get('/categories'),
  getOblasts:           ()         => api.get('/oblasts'),
  getDistricts:         ()         => api.get('/districts'),
  getDistrictsByOblast: (oblastId) => api.get(`/districts?oblast_id=${oblastId}`),
  register:             (data)     => api.post('/providers', data)
}

export const listingsApi = {
  getAll:       (params)    => api.get('/listings', { params }),
  getOne:       (id)        => api.get(`/listings/${id}`),
  getCategories:()          => api.get('/listings/categories'),
  create:       (data)      => api.post('/listings', data),
  contact:      (id, kind)  => api.post(`/listings/${id}/contact`, { kind }),
  getMine:      ()          => api.get('/me/listings'),
  deleteMine:   (id)        => api.post(`/me/listings/${id}/delete`),
  uploadPhotos: (formData)  => api.post('/listings/photos', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000
  })
}

export const adminApi = {
  login:         (data)         => api.post('/admin/login', data),
  getStats:      ()             => api.get('/admin/stats'),
  getListings:   (params)       => api.get('/admin/listings', { params }),
  updateListing: (id, data)     => api.patch(`/admin/listings/${id}`, data),
  listingAction: (id, action)   => api.post(`/admin/listings/${id}/${action}`),
  getReports:    ()             => api.get('/admin/reports'),
  reportAction:  (id, action)   => api.post(`/admin/reports/${id}/${action}`),
  getBans:       ()             => api.get('/admin/bans'),
  addBan:        (data)         => api.post('/admin/bans', data),
  removeBan:     (phone)        => api.delete(`/admin/bans/${phone}`),
  getUsers:      (params)       => api.get('/admin/users', { params }),
  userAction:    (id, action)   => api.post(`/admin/users/${id}/${action}`),
  getSettings:   ()             => api.get('/admin/settings'),
  saveSettings:  (data)         => api.put('/admin/settings', data),
  getAi:         ()             => api.get('/admin/ai'),
  saveAi:        (data)         => api.put('/admin/ai', data),
  testAi:        (id, model)    => api.post('/admin/ai/test', { id, model }, { timeout: 90000 }),
  getLog:        ()             => api.get('/admin/log')
}

export const reportApi = {
  send: (type, id) => api.post('/report', { type, id })
}

export default api
