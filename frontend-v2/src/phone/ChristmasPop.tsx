// クリスマス仕様の日（12/24・25）に開いたとき、「Merry Christmas!」を雪と一緒に一瞬だけ出す。
// 出し方はハロウィン（HalloweenPop.tsx）と同じ。押せばすぐ消える。動きを減らす設定の人には、雪を出さない。

import { useEffect, useState } from 'react';
import { christmasDay, selfColor, slimeSvg } from '../field/campusField';

const SHOW_MS = 2600;

export function ChristmasPop() {
  const [day] = useState(() => christmasDay());
  const [show, setShow] = useState(() => day !== null);

  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setShow(false), SHOW_MS);
    return () => clearTimeout(t);
  }, [show]);

  if (!show) return null;
  return (
    <div className="hw-pop xm-pop" role="status" aria-live="polite" onClick={() => setShow(false)}>
      <div className="hw-confetti" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <i key={i} style={{
            left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.06}s`,
            ['--x' as string]: `${((i * 53) % 80) - 40}px`, ['--r' as string]: '0deg',
          }} />
        ))}
      </div>
      <div className="hw-card">
        <span className="xm-slime" dangerouslySetInnerHTML={{ __html: slimeSvg(selfColor(), 'christmas') }} />
        <p>Merry Christmas!</p>
        <small>{day === 'eve' ? '今日のCOKOYOは、クリスマスイブ仕様' : '今日のCOKOYOは、クリスマス仕様'}</small>
      </div>
    </div>
  );
}
