import React, { useState } from "react";
import { useMutation } from "@apollo/client";
import { GET_OR_CREATE_MISC_PRODUCT } from "../graphql/mutations";
import { roundMoney2 } from "../utils/taxAmounts";

export type MiscItem = {
    productId: string;
    name: string;
    price: number;
    quantity: number;
    /** null = no va a cocina */
    kitchenCategoryId: string | null;
};

type MiscItemModalProps = {
    branchId: string;
    categories: { id: string; name: string }[];
    onAdd: (item: MiscItem) => void;
    onClose: () => void;
};

const NO_KITCHEN = "none";
const NAME_MAX = 100;

const fieldClass =
    "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const labelClass =
    "mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300";

/** Vender algo que no está en la carta: el nombre y el precio valen solo para esta línea. */
const MiscItemModal: React.FC<MiscItemModalProps> = ({
    branchId,
    categories,
    onAdd,
    onClose,
}) => {
    const [name, setName] = useState("");
    const [price, setPrice] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [kitchen, setKitchen] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [getProduct, { loading }] = useMutation(GET_OR_CREATE_MISC_PRODUCT);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        const cleanName = name.trim().replace(/\s+/g, " ").toUpperCase();
        const cleanPrice = roundMoney2(Number(price.replace(",", ".")) || 0);
        const cleanQuantity = Number(quantity);
        if (cleanName.length < 2) return setError("Escriba qué se está vendiendo.");
        if (cleanPrice <= 0) return setError("El precio debe ser mayor que 0.");
        if (!Number.isInteger(cleanQuantity) || cleanQuantity < 1)
            return setError("La cantidad debe ser un número entero mayor que 0.");
        if (!kitchen) return setError("Indique a qué cocina va, o que no va a cocina.");

        setError(null);
        try {
            const { data } = await getProduct({ variables: { branchId } });
            const result = data?.getOrCreateMiscProduct;
            if (!result?.success || !result.product?.id) {
                setError(result?.message || "No se pudo agregar el misceláneo.");
                return;
            }
            onAdd({
                productId: String(result.product.id),
                name: cleanName,
                price: cleanPrice,
                quantity: cleanQuantity,
                kitchenCategoryId: kitchen === NO_KITCHEN ? null : kitchen,
            });
            onClose();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo agregar el misceláneo.",
            );
        }
    };

    return (
        <div className="fixed inset-0 z-[11000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
            <form
                onSubmit={handleSubmit}
                role="dialog"
                aria-modal="true"
                aria-labelledby="misc-item-title"
                className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl bg-white shadow-2xl dark:bg-slate-900"
            >
                <div className="border-b border-slate-100 p-6 dark:border-slate-800">
                    <h3
                        id="misc-item-title"
                        className="text-xl font-black tracking-tight text-slate-800 dark:text-slate-100"
                    >
                        Agregar misceláneo
                    </h3>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Para vender algo que no está en la carta. El nombre
                        saldrá en la comanda y en el comprobante.
                    </p>
                </div>

                <div className="space-y-4 p-6">
                    <div>
                        <label htmlFor="misc-name" className={labelClass}>
                            Nombre
                        </label>
                        <input
                            id="misc-name"
                            autoFocus
                            value={name}
                            maxLength={NAME_MAX}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Ej. Porción de chicharrón de pota"
                            className={fieldClass}
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="misc-price" className={labelClass}>
                                Precio unitario (S/)
                            </label>
                            <input
                                id="misc-price"
                                inputMode="decimal"
                                value={price}
                                onChange={(e) =>
                                    setPrice(
                                        e.target.value.replace(/[^\d.,]/g, ""),
                                    )
                                }
                                placeholder="0.00"
                                className={fieldClass}
                            />
                        </div>
                        <div>
                            <label htmlFor="misc-qty" className={labelClass}>
                                Cantidad
                            </label>
                            <input
                                id="misc-qty"
                                inputMode="numeric"
                                value={quantity}
                                onChange={(e) =>
                                    setQuantity(
                                        e.target.value.replace(/\D/g, ""),
                                    )
                                }
                                className={fieldClass}
                            />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="misc-kitchen" className={labelClass}>
                            Cocina
                        </label>
                        <select
                            id="misc-kitchen"
                            value={kitchen}
                            onChange={(e) => setKitchen(e.target.value)}
                            className={fieldClass}
                        >
                            <option value="" disabled>
                                Elija una opción
                            </option>
                            <option value={NO_KITCHEN}>No va a cocina</option>
                            {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            Se imprime donde salen los platos de esa categoría.
                        </p>
                    </div>
                    {error && (
                        <p
                            role="alert"
                            className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                            {error}
                        </p>
                    )}
                </div>

                <div className="flex gap-3 border-t border-slate-100 p-6 dark:border-slate-800">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 rounded-2xl bg-indigo-600 py-3 text-sm font-black text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {loading ? "Agregando..." : "Agregar"}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default MiscItemModal;
