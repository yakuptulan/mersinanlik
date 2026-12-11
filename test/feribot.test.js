import test from 'node:test';
import assert from 'node:assert/strict';
import { takvimiCoz } from '../src/feribot.js';

const html = `<table id="table_sefer_takvimi" class="table"> <thead> <tr> <th></th> <th>Girne - Tasucu</th> <th>Tasucu - Girne</th> </tr> </thead>
<tr> <td rowspan="1"><b>14/12/2026<br />Pazartesi</b></td> <td> 23:30<br />GRAND MASTER(Deniz Otobüsü/Fast Ferry) </td> <td> 14:30<br />GRAND MASTER(Deniz Otobüsü/Fast Ferry) </td> </tr>
<tr> <td rowspan="1"><b>15/12/2026<br />Salı</b></td> <td> &nbsp; </td> <td> 23:30<br />VİA-MARE (Feribot/Ro-Pax) </td> </tr></table>`;

test('feribot takvimi çözülür', () => {
  const s = takvimiCoz(html);
  assert.equal(s.length, 3);
  assert.deepEqual(s[0], { tarih: '2026-12-14', yon: 'girne-tasucu', saat: '23:30', gemi: 'GRAND MASTER', tur: 'hizli' });
  assert.equal(s[2].tur, 'feribot');
  assert.equal(s[2].gemi, 'VİA-MARE');
});
