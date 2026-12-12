import type { Material } from "../types";

export const MATERIALS: Material[] = ["PLA", "PLA+", "PETG", "ASA", "ABS", "TPU"];

export const ORDER_STATUSES = [
  "received",
  "confirmed",
  "designing",
  "queued_for_print",
  "printing",
  "quality_check",
  "packing",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export const STATUS_LABELS: Record<"ar" | "fr" | "en", Record<string, string>> = {
  ar: {
    received: "تم استلام الطلب",
    confirmed: "تم تأكيد الطلب",
    designing: "تجهيز التصميم",
    queued_for_print: "في قائمة الطباعة",
    printing: "قيد الطباعة",
    quality_check: "مراقبة الجودة",
    packing: "التغليف",
    shipped: "تم الشحن",
    delivered: "تم التسليم",
    cancelled: "ملغى",
  },
  fr: {
    received: "Commande reçue",
    confirmed: "Commande confirmée",
    designing: "Préparation du modèle",
    queued_for_print: "En attente d'impression",
    printing: "Impression en cours",
    quality_check: "Contrôle qualité",
    packing: "Emballage",
    shipped: "Expédiée",
    delivered: "Livrée",
    cancelled: "Annulée",
  },
  en: {
    received: "Order received",
    confirmed: "Order confirmed",
    designing: "Design preparation",
    queued_for_print: "Queued for printing",
    printing: "Printing",
    quality_check: "Quality check",
    packing: "Packing",
    shipped: "Shipped",
    delivered: "Delivered",
    cancelled: "Cancelled",
  },
};
