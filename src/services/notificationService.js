const prisma = require("../prismaClient");
const { createBadRequestError } = require("../utils");

const markNotificationAsReadService = async (notificationId, currentUserId) => {
  if (!notificationId) {
    createBadRequestError("شناسه اعلان الزامی است.", 400);
  }

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) {
    createBadRequestError("اعلان یافت نشد.", 404);
  }

  if (notification.userId !== currentUserId) {
    createBadRequestError("اجازه دسترسی به این اعلان را ندارید.", 403);
  }

  return prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });
};

const NOTIFICATION_LIST_DEFAULT_LIMIT = 20;
const NOTIFICATION_LIST_MAX_LIMIT = 50;

const resolveNotificationListParams = (query = {}) => {
  const limitRaw = query.limit;
  const offsetRaw = query.offset;

  const limit =
    limitRaw === undefined || limitRaw === null || limitRaw === ""
      ? NOTIFICATION_LIST_DEFAULT_LIMIT
      : Number(limitRaw);

  const offset =
    offsetRaw === undefined || offsetRaw === null || offsetRaw === ""
      ? 0
      : Number(offsetRaw);

  return {
    limit: Math.min(Math.max(limit, 1), NOTIFICATION_LIST_MAX_LIMIT),
    offset: Math.max(offset, 0),
  };
};

const getUserNotificationsService = async (
  currentUserId,
  { limit, offset } = {},
) => {
  const resolved = resolveNotificationListParams({ limit, offset });

  return prisma.notification.findMany({
    where: { userId: currentUserId },
    orderBy: [{ isRead: "asc" }, { createdAt: "desc" }],
    take: resolved.limit,
    skip: resolved.offset,
  });
};

const deleteNotificationService = async (notificationId, currentUserId) => {
  if (!notificationId) {
    createBadRequestError("شناسه اعلان الزامی است.", 400);
  }

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) {
    createBadRequestError("اعلان یافت نشد.", 404);
  }

  if (notification.userId !== currentUserId) {
    createBadRequestError("اجازه حذف این اعلان را ندارید.", 403);
  }

  if (!notification.isRead) {
    createBadRequestError("فقط اعلان‌های خوانده‌شده قابل حذف هستند.", 400);
  }

  await prisma.notification.delete({
    where: { id: notificationId },
  });

  return { id: notificationId, deleted: true };
};

module.exports = {
  NOTIFICATION_LIST_DEFAULT_LIMIT,
  NOTIFICATION_LIST_MAX_LIMIT,
  resolveNotificationListParams,
  markNotificationAsReadService,
  getUserNotificationsService,
  deleteNotificationService,
};
