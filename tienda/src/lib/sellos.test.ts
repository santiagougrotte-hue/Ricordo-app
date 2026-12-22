import { describe, expect, it } from 'vitest';
import { cardMessage, earned, filledSlots } from './sellos';

const s = { minOrder: 25000, giftHalf: 'SALSA', giftFull: 'PIZZA', giftFriends: 'LASAÑA', giftNewcomer: 'x' };
describe('reglas del cartoncito', () => {
  it('llena 4 y vuelve a empezar con el quinto', () => {
    expect([0, 1, 2, 3, 4, 5, 8, 9].map(filledSlots)).toEqual([0, 1, 2, 3, 4, 1, 4, 1]);
  });
  it('el regalo queda ganado un sello antes, porque viaja con el 2.º y el 4.º pedido', () => {
    const of = (n: number) => earned(n, 0).map((g) => g.kind + g.n);
    expect(of(0)).toEqual([]);
    expect(of(1)).toEqual(['half1']);
    expect(of(2)).toEqual(['half1']);
    expect(of(3)).toEqual(['half1', 'full1']);
    expect(of(4)).toEqual(['half1', 'full1']);
    expect(of(5)).toEqual(['half1', 'full1', 'half2']);
  });
  it('un regalo cada dos amigos que compraron', () => {
    expect([0, 1, 2, 3, 4].map((f) => earned(0, f).length)).toEqual([0, 0, 1, 1, 2]);
  });
  it('el mensaje acompaña cada paso', () => {
    expect(cardMessage(1, s)).toContain('próximo pedido viene con SALSA');
    expect(cardMessage(2, s)).toContain('Te faltan 2 pedidos');
    expect(cardMessage(3, s)).toContain('próximo pedido viene con PIZZA');
    expect(cardMessage(4, s)).toContain('completo');
    expect(cardMessage(5, s)).toContain('SALSA');
  });
});
