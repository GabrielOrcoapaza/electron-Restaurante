import React from "react";
import { useQuery } from "@apollo/client";
import { GET_MISC_SALES } from "../../graphql/queries";

type MiscSale = {
    id: string;
    date: string;
    order: number;
    name: string;
    quantity: number;
    unitPrice: number;
    total: number;
    createdByName: string;
    kitchenCategoryName: string;
};

const money = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

/** Detalle de misceláneos del periodo. No ocupa espacio si no se vendió ninguno. */
const ReportMiscSales: React.FC<{
    branchId: string;
    startDate: string;
    endDate: string;
}> = ({ branchId, startDate, endDate }) => {
    const { data } = useQuery(GET_MISC_SALES, {
        variables: { branchId, startDate, endDate },
        fetchPolicy: "network-only",
    });
    const sales: MiscSale[] = data?.miscSales ?? [];
    if (!sales.length) return null;
    const total = sales.reduce((sum, s) => sum + Number(s.total), 0);

    return (
        <div className="overflow-hidden rounded-[32px] border border-slate-100 bg-white shadow-sm dark:border-slate-800/50 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-6 dark:border-slate-800/50">
                <div>
                    <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">
                        Misceláneos
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        Ventas fuera de carta. Si algo se repite, conviene
                        agregarlo a la carta.
                    </p>
                </div>
                <span className="text-lg font-black tabular-nums text-slate-800 dark:text-slate-100">
                    {money.format(total)}
                </span>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-700 dark:text-slate-200">
                    <thead className="text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                            <th className="px-6 py-3 font-semibold">Fecha</th>
                            <th className="px-3 py-3 font-semibold">Orden</th>
                            <th className="px-3 py-3 font-semibold">Nombre</th>
                            <th className="px-3 py-3 font-semibold">Cocina</th>
                            <th className="px-3 py-3 font-semibold">Registró</th>
                            <th className="px-3 py-3 text-right font-semibold">Cant.</th>
                            <th className="px-3 py-3 text-right font-semibold">Precio</th>
                            <th className="px-6 py-3 text-right font-semibold">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sales.map((s) => (
                            <tr
                                key={s.id}
                                className="border-t border-slate-100 dark:border-slate-800"
                            >
                                <td className="whitespace-nowrap px-6 py-3">
                                    {new Date(s.date).toLocaleString("es-PE", {
                                        dateStyle: "short",
                                        timeStyle: "short",
                                    })}
                                </td>
                                <td className="px-3 py-3">{s.order}</td>
                                <td className="px-3 py-3 font-semibold">{s.name}</td>
                                <td className="px-3 py-3">
                                    {s.kitchenCategoryName || "No fue a cocina"}
                                </td>
                                <td className="px-3 py-3">{s.createdByName || "—"}</td>
                                <td className="px-3 py-3 text-right tabular-nums">{s.quantity}</td>
                                <td className="px-3 py-3 text-right tabular-nums">
                                    {money.format(Number(s.unitPrice))}
                                </td>
                                <td className="px-6 py-3 text-right font-semibold tabular-nums">
                                    {money.format(Number(s.total))}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default ReportMiscSales;
