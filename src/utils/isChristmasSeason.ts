/** 1 dic – 6 ene (inclusive), hora local del navegador */
export function isChristmasSeason(date: Date = new Date()): boolean {
    const month = date.getMonth(); // 0 = enero, 11 = diciembre
    const day = date.getDate();

    if (month === 11) return true;
    if (month === 0 && day <= 6) return true;
    return false;
}