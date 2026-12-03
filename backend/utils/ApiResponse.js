export function successResponse(res, data, {
  status = 200,
  message = undefined,
} = {}) {
  return res.status(status).json({
    success: true,
    ...(message ? { message } : {}),
    data,
  });
}

export function paginatedResponse(res, data, pagination) {
  return res.status(200).json({
    success: true,
    data,
    pagination,
  });
}
