// かくれんぼの切り替え（ホームに置く）

import { useApp } from '../app/AppContext';
import { Icon } from './ui';
import { jp } from './jp';

export function HideCard() {
  const { me, toggleHide } = useApp();
  if (!me) return null;
  return jp(
    <div className="card">
      <button className={`setting${me.hidden ? ' on' : ''}`} onClick={() => void toggleHide()} aria-pressed={me.hidden}>
        <span className="ico"><Icon.Hide /></span>
        <span className="sbody">
          <span className="stitle">かくれんぼ</span>
          <span className="ssub">{me.hidden ? 'フレンドには「いません」に見えています' : 'フレンドに「いません」と見せます'}</span>
        </span>
        <span className="switch" />
      </button>
    </div>
  );
}
