# Drenaje pluvial de una losa

Esta nota estima el caudal de diseño con el **método racional**. Ver también [Resultados](#resultados) y [Pendientes](#pendientes).

## Fórmula

El caudal pico se calcula con $Q = C i A$, donde $C$ es el coeficiente de escorrentía, $i$ la intensidad y $A$ el área.

Para pasar a litros por segundo se usa:

$$
Q = \frac{C \, i \, A}{3.6}
$$

También se acepta la notación \(i = \frac{P}{t}\) y en bloque:

\[
t_c = 0.0195 \left( \frac{L^3}{H} \right)^{0.385}
\]

## Datos

| Parámetro | Símbolo | Valor | Unidad |
|-----------|:-------:|------:|--------|
| Coeficiente | $C$ | 0.90 | — |
| Intensidad | $i$ | 120 | mm/h |
| Área | $A$ | 0.05 | km² |

## Cálculo

```python
C, i, A = 0.90, 120, 0.05
Q = C * i * A / 3.6   # m³/s
print(f"Q = {Q:.2f} m³/s")
```

## Resultados

El caudal es $Q \approx 1.50\ \text{m}^3/\text{s}$, que entra en un canal de `0.60 m` de ancho.

![Esquema](icons/icon-192.png)

## Pendientes

- [x] Revisar el coeficiente $C$
- [ ] Confirmar la intensidad con la curva IDF
- [ ] Dibujar el canal
