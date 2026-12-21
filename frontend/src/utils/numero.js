// Cantidades de la hoja IPV. Se pueden escribir con coma o con punto decimal
// (y con operaciones sencillas: 12+6, 3*4), y se muestran siempre con coma y
// tres decimales, como en el modelo en papel: 28,000. La BD guarda números;
// la coma es solo cómo se ven y cómo se escriben.

// Evalúa expresiones aritméticas simples (+ - * / y paréntesis) sin usar
// eval(): evita ejecutar JS arbitrario y el bug de los literales octales
// legacy de JS (eval("013") da 11, no 13). Espera punto decimal.
export function evaluarExpresion(expr) {
    let i = 0;
    const skipSpaces = () => { while (expr[i] === ' ') i++; };
    const parseNumber = () => {
        skipSpaces();
        const start = i;
        if (expr[i] === '+' || expr[i] === '-') i++;
        const digitsStart = i;
        while (i < expr.length && /[0-9.]/.test(expr[i])) i++;
        if (i === digitsStart) throw new Error('número esperado');
        const literal = expr.slice(digitsStart, i);
        // "1.234.5" no es un número: parseFloat lo cortaría en 1.234 sin avisar.
        if ((literal.match(/\./g) || []).length > 1 || literal === '.') {
            throw new Error('número mal escrito');
        }
        return parseFloat(expr.slice(start, i));
    };
    const parseFactor = () => {
        skipSpaces();
        if (expr[i] === '(') {
            i++;
            const value = parseExpr();
            skipSpaces();
            if (expr[i] !== ')') throw new Error('paréntesis sin cerrar');
            i++;
            return value;
        }
        return parseNumber();
    };
    const parseTerm = () => {
        let value = parseFactor();
        skipSpaces();
        while (expr[i] === '*' || expr[i] === '/') {
            const op = expr[i]; i++;
            const rhs = parseFactor();
            value = op === '*' ? value * rhs : value / rhs;
            skipSpaces();
        }
        return value;
    };
    const parseExpr = () => {
        let value = parseTerm();
        skipSpaces();
        while (expr[i] === '+' || expr[i] === '-') {
            const op = expr[i]; i++;
            const rhs = parseTerm();
            value = op === '+' ? value + rhs : value - rhs;
            skipSpaces();
        }
        return value;
    };
    const result = parseExpr();
    skipSpaces();
    if (i !== expr.length) throw new Error('expresión inválida');
    return result;
}

// Lee lo escrito en una casilla. Devuelve { valor } (redondeado a tres
// decimales) o { error } con el motivo, para no guardar nunca una cifra
// distinta de la escrita sin avisar. Vacío cuenta como 0.
export function leerCantidad(texto) {
    const crudo = String(texto ?? '').trim();
    // «1.000» o «2.500»: en español el punto separa los miles, pero aquí
    // también vale como decimal. No se adivina: se pide escribirlo sin duda.
    if (/^\d{1,3}(\.\d{3})+$/.test(crudo)) {
        const miles = crudo.replace(/\./g, '');
        const partes = crudo.split('.');
        return {
            error: partes.length === 2
                ? `es ambiguo: escribe ${miles} o ${paraEditar(Number(crudo))}`
                : `lleva puntos de miles: escríbelo sin puntos (${miles})`,
        };
    }
    const t = crudo.replace(/,/g, '.');
    if (t === '') return { valor: 0 };
    let n;
    try {
        n = evaluarExpresion(t);
    } catch {
        return { error: 'no es una cantidad válida' };
    }
    if (!Number.isFinite(n)) return { error: 'no es una cantidad válida' };
    if (n < 0) return { error: 'no puede ser negativa' };
    return { valor: Math.round(n * 1000) / 1000 };
}

// Unidades enteras con punto de miles, también de cuatro cifras: 12500 ->
// "12.500", 1250 -> "1.250" (el formato es-ES por defecto deja "1250").
const enteros = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
export const fmtEntero = (n) => enteros.format(n);

// 28 -> "28,000"
export function fmtCantidad(n) {
    return (Number(n) || 0).toFixed(3).replace('.', ',');
}

// Diferencia con signo, para que no dependa solo del color: faltante con el
// signo menos tipográfico (−1,000), sobrante con más (+3,730), cero sin signo.
export function fmtDiferencia(n) {
    const v = Number(n) || 0;
    if (v < -0.0005) return `−${fmtCantidad(Math.abs(v))}`;
    if (v > 0.0005) return `+${fmtCantidad(v)}`;
    return fmtCantidad(0);
}

// Cifra para editar en la casilla: sin ceros de relleno, con coma.
// 28.5 -> "28,5"
export function paraEditar(n) {
    return String(Number(n) || 0).replace('.', ',');
}
