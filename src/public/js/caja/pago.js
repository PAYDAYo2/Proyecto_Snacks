// Pago SIMULADO: el servidor valida igual y nunca guarda el numero completo de la tarjeta ni el CVV
(() => {
    const {el, centavos, dinero, casilla} = window.Caja
    const luhn = (n) => { let s = 0, d = false; for (let i = n.length - 1; i >= 0; i--) { let x = Number(n[i]); if (d) { x *= 2; if (x > 9) x -= 9 } s += x; d = !d } return s % 10 === 0 }
    const marca = (n) => /^4/.test(n) ? 'Visa' : /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'American Express' : ''

    window.Caja.formularioPago = function ({total, cat, alCambiar}) {
        const e = {metodo: 'efectivo', recibido: '', tipo: 'credito', numero: '', titular: '', vence: '', cvv: '', banco: '', referencia: ''}
        let totalC = total
        const nodo = el('div', 'pg')
        const metodos = el('div', 'k-casillas pg-metodos')
        const panel = el('div', 'pg-panel')
        const notificar = () => { if (alCambiar) alCambiar() }

        for (const [valor, nombre, detalle] of [['efectivo', 'Efectivo', 'Monto recibido y cambio'], ['tarjeta', 'Tarjeta', 'Crédito o débito'], ['transferencia', 'Transferencia', 'Banco y clave de rastreo']]) {
            metodos.append(casilla({tipo: 'radio', name: 'pago-metodo', nombre, detalle, marcada: e.metodo === valor, onChange: () => { e.metodo = valor; pintar(); notificar() }}).label)
        }
        nodo.append(metodos, panel)

        function campo(etiqueta, input, nota) {
            const d = el('div', 'pg-campo'); const l = el('label', 'k-etiqueta', etiqueta); input.id = 'pg-' + etiqueta.replace(/\W/g, ''); l.htmlFor = input.id
            d.append(l, input); if (nota) d.append(el('small', 'pg-nota', nota)); return d
        }
        function entrada(valor, onInput, extra = {}) {
            const i = el('input', 'k-campo'); i.value = valor; i.autocomplete = 'off'; Object.assign(i, extra)
            i.addEventListener('input', () => { onInput(i); notificar() }); return i
        }

        function pintar() {
            panel.replaceChildren()
            if (!e.metodo) return
            panel.append(el('div', 'pg-sim', 'Pago simulado'))
            if (e.metodo === 'efectivo') {
                const fila = el('div', 'v-fila')
                const rec = entrada(e.recibido, (i) => { e.recibido = i.value; actualizarCambio() }, {type: 'number', min: 0, step: '0.5', inputMode: 'decimal'})
                fila.append(campo('Monto recibido', rec))
                const resultado = el('div', 'pg-cambio'); fila.append(resultado)
                panel.append(fila)
                const sugeridos = new Set([totalC / 100])
                for (const m of [50, 100, 200, 500, 1000]) { const v = Math.ceil(totalC / 100 / m) * m; if (v >= totalC / 100) sugeridos.add(v) }
                const rapidos = el('div', 'pg-rapidos')
                for (const v of [...sugeridos].sort((a, b) => a - b).slice(0, 4)) {
                    const b = el('button', 'a-btn', v === totalC / 100 ? 'Exacto' : '$' + v); b.type = 'button'
                    b.addEventListener('click', () => { e.recibido = String(v); rec.value = String(v); actualizarCambio(); notificar() }); rapidos.append(b)
                }
                panel.append(rapidos)
                function actualizarCambio() {
                    const r = centavos(e.recibido || 0)
                    resultado.className = 'pg-cambio ' + (e.recibido === '' ? '' : r >= totalC ? 'ok' : 'falta')
                    resultado.textContent = e.recibido === '' ? 'Cambio: —' : r >= totalC ? 'Cambio: ' + dinero(r - totalC) : 'Faltan ' + dinero(totalC - r)
                }
                actualizarCambio()
            } else if (e.metodo === 'tarjeta') {
                const tipos = el('div', 'k-casillas pg-tipos')
                for (const [v, n] of [['credito', 'Crédito'], ['debito', 'Débito']]) tipos.append(casilla({tipo: 'radio', name: 'pg-tarjeta-tipo', nombre: n, marcada: e.tipo === v, onChange: () => { e.tipo = v; notificar() }}).label)
                panel.append(tipos)
                const insignia = el('span', 'pg-marca', marca(e.numero))
                const num = entrada(e.numero, (i) => {
                    const d = i.value.replace(/\D/g, '').slice(0, 19); e.numero = d.replace(/(.{4})/g, '$1 ').trim(); i.value = e.numero; insignia.textContent = marca(d)
                }, {inputMode: 'numeric', maxLength: 23})
                const filaNum = el('div', 'pg-campo'); const ln = el('label', 'k-etiqueta', 'Número de tarjeta'); num.id = 'pg-numero'; ln.htmlFor = 'pg-numero'
                const caja = el('div', 'pg-numero'); caja.append(num, insignia); filaNum.append(ln, caja)
                filaNum.append(el('small', 'pg-nota', 'Prueba: 4242 4242 4242 4242 (aprobada) · 4000 0000 0000 0002 (rechazada)'))
                panel.append(filaNum)
                const fila = el('div', 'v-fila')
                fila.append(
                    campo('Titular', entrada(e.titular, (i) => { e.titular = i.value }, {maxLength: 60})),
                    campo('Vence (MM/AA)', entrada(e.vence, (i) => { const d = i.value.replace(/\D/g, '').slice(0, 4); e.vence = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; i.value = e.vence }, {inputMode: 'numeric', maxLength: 5})),
                    campo('CVV', entrada(e.cvv, (i) => { e.cvv = i.value.replace(/\D/g, '').slice(0, 4); i.value = e.cvv }, {type: 'password', inputMode: 'numeric', maxLength: 4})))
                panel.append(fila)
            } else {
                const c = cat.cuenta_transferencia
                const cuenta = el('div', 'pg-cuenta')
                cuenta.append(el('strong', '', 'Cuenta destino (ejemplo)'), el('span', '', c.banco + ' · ' + c.titular), el('span', 'pg-clabe', 'CLABE ' + c.clabe.replace(/(\d{3})(\d{3})(\d{11})(\d)/, '$1 $2 $3 $4')))
                panel.append(cuenta)
                const sel = el('select', 'k-campo'); const vacio = el('option', '', 'Elige el banco'); vacio.value = ''; sel.append(vacio)
                for (const b of cat.bancos) { const o = el('option', '', b); o.value = b; sel.append(o) }
                sel.value = e.banco; sel.addEventListener('change', () => { e.banco = sel.value; notificar() })
                const fila = el('div', 'v-fila')
                fila.append(campo('Banco de origen', sel), campo('Clave de rastreo / referencia', entrada(e.referencia, (i) => { e.referencia = i.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 30); i.value = e.referencia }, {maxLength: 30}), '6 a 30 letras o números'))
                panel.append(fila)
            }
        }

        function problemas() {
            const p = []
            if (!e.metodo) return ['Forma de pago']
            if (e.metodo === 'efectivo') {
                if (e.recibido === '') p.push('Monto recibido'); else if (centavos(e.recibido) < totalC) p.push('El monto recibido no alcanza')
            } else if (e.metodo === 'tarjeta') {
                const n = e.numero.replace(/\s/g, '')
                if (!/^\d{13,19}$/.test(n) || !luhn(n)) p.push('Número de tarjeta válido')
                if (e.titular.trim().length < 3) p.push('Titular de la tarjeta')
                const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(e.vence)
                if (!m) p.push('Vigencia MM/AA'); else { const h = new Date(); const a = 2000 + Number(m[2]); if (a < h.getFullYear() || (a === h.getFullYear() && Number(m[1]) < h.getMonth() + 1)) p.push('Tarjeta vencida') }
                if (!/^\d{3,4}$/.test(e.cvv)) p.push('CVV')
            } else {
                if (!e.banco) p.push('Banco de origen')
                if (!/^[A-Za-z0-9]{6,30}$/.test(e.referencia)) p.push('Clave de rastreo (6 a 30 caracteres)')
            }
            return p
        }
        function leer() {
            if (e.metodo === 'efectivo') return {metodo: 'efectivo', recibido: Number(e.recibido)}
            if (e.metodo === 'tarjeta') return {metodo: 'tarjeta', tarjeta: {numero: e.numero.replace(/\s/g, ''), titular: e.titular.trim(), vence: e.vence, cvv: e.cvv, tipo: e.tipo}}
            return {metodo: 'transferencia', transferencia: {banco: e.banco, referencia: e.referencia}}
        }
        // Despues de enviar se borran los datos sensibles de la pantalla
        function limpiar() { e.numero = ''; e.cvv = ''; e.vence = ''; e.titular = ''; if (e.metodo === 'tarjeta') pintar() }
        function setTotal(c) { totalC = c; if (e.metodo === 'efectivo') pintar() }
        function resumen() { return e.metodo ? ({efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}[e.metodo]) : '' }
        pintar()
        return {nodo, problemas, leer, limpiar, setTotal, resumen}
    }
})()
