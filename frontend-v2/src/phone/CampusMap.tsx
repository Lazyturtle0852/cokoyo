// 地図：だれがどの建物にいるか
//
// ホーム上部のキャンパスの図をタップすると出てくる。
// 建物まで見えるのはベストフレンド同士のときだけなので、
// キャンパスにはいるけれど場所が分からない人は、下のトレイにまとめる。
// （出し分けはバックエンドがやっている。ここに来る時点で buildingKey が無い。）
//
// ベストフレンドや自分でも、建物が分からないことがある。大学のAPIが建物に結びつけていない
// アクセスポイントのうち、名前からも場所を当てられないもの（backend/src/dtc.ts の AP_PLACES）に
// つながっているとき。ほとんどは建物の外のアクセスポイントなので、
// 「ベストフレンド同士だと見えます」とは出さず、「建物の外にいる可能性があります」と出す。

import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { colorOf, eventOf, selfColor, shade, slimeSvg } from '../field/campusField';
import { MAP_BUILDINGS, MAP_H, MAP_IMAGE, MAP_W, TAG_FONT, TAG_H, thumbBox, type MapBuilding } from '../field/campusMap';
import { Avatar, Icon, when } from './ui';

const SELF_ID = '__self';

interface Pin {
  id: string;
  name: string;
  color: string;
  self: boolean;
  /** ベストフレンド同士か（建物が分からない理由の出し分けに使う） */
  best: boolean;
}

export function CampusMap() {
  const { me, friends, lastCheck: lc, closeMap, check, checking } = useApp();
  const [picked, setPicked] = useState<string | null>(null);

  if (!me || !friends) return null;

  const named = new Map(friends.friends.map((f) => [f.userId, f.displayName]));
  const bests = new Set(friends.friends.filter((f) => f.best === 'best').map((f) => f.userId));

  // 建物ごとに、そこにいる人を集める
  const byBuilding = new Map<string, Pin[]>();
  const put = (key: string, pin: Pin) => {
    const list = byBuilding.get(key);
    if (list) list.push(pin);
    else byBuilding.set(key, [pin]);
  };

  if (lc?.me.presence === 'present' && lc.me.buildingKey) {
    put(lc.me.buildingKey, { id: SELF_ID, name: 'あなた', color: selfColor(), self: true, best: true });
  }
  const somewhere: Pin[] = [];
  for (const f of lc?.friends ?? []) {
    if (!f.present) continue;
    const pin: Pin = {
      id: f.userId,
      name: named.get(f.userId) ?? '',
      color: colorOf(f.userId),
      self: false,
      best: bests.has(f.userId),
    };
    if (f.buildingKey) put(f.buildingKey, pin);
    else somewhere.push(pin);
  }
  // 自分が在校していて、建物までは分からないとき
  if (lc?.me.presence === 'present' && !lc.me.buildingKey) {
    somewhere.unshift({ id: SELF_ID, name: 'あなた', color: selfColor(), self: true, best: true });
  }

  const here = picked ? (byBuilding.get(picked) ?? []) : [];
  const pickedBuilding = picked ? MAP_BUILDINGS.find((b) => b.key === picked) : undefined;
  const total = [...byBuilding.values()].reduce((n, l) => n + l.length, 0) + somewhere.length;

  return (
    <div className="map-screen">
      <div className="map-bar">
        <button className="map-back" onClick={closeMap} aria-label="ホームにもどる"><Icon.Back /></button>
        <div className="map-title">
          キャンパスの地図
          <span>{lc ? `${when(lc.checkedAt)} 時点・${total}人` : 'まだ確認していません'}</span>
        </div>
      </div>

      <div className="map-body">
        <div className="map-stage">
          <svg
            className="map-svg"
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            role="img"
            aria-label="キャンパスの地図。建物をタップすると、そこにいる人が出ます"
          >
            <image href={MAP_IMAGE} width={MAP_W} height={MAP_H} />
            <text className="map-pond" x={208} y={331} textAnchor="middle" fontSize={TAG_FONT} aria-hidden="true">鴨池</text>
            {MAP_BUILDINGS.map((b) => (
              <Building
                key={b.key}
                b={b}
                count={byBuilding.get(b.key)?.length ?? 0}
                on={picked === b.key}
                onPick={() => setPicked((p) => (p === b.key ? null : b.key))}
              />
            ))}
            <text className="map-credit" x={MAP_W - 8} y={MAP_H - 7} textAnchor="end" fontSize="7">© OpenStreetMap contributors</text>
          </svg>

          {/* スライムは建物の上にのせる。SVGの座標を％に直して重ねる */}
          <div className="map-pins">
            {MAP_BUILDINGS.map((b) => {
              const pins = byBuilding.get(b.key);
              if (!pins?.length) return null;
              return (
                <button
                  key={b.key}
                  className={`map-pin ${b.pin.side}${picked === b.key ? ' on' : ''}`}
                  // 札のすぐそばに立たせて、字を隠さないようにする
                  style={{ left: `${(b.pin.x / MAP_W) * 100}%`, top: `${(b.pin.y / MAP_H) * 100}%` }}
                  onClick={() => setPicked((p) => (p === b.key ? null : b.key))}
                  aria-label={`${b.label}に${pins.length}人`}
                >
                  {pins.slice(0, 3).map((p) => (
                    <span
                      key={p.id}
                      className={`map-slime${p.self ? ' self' : ''}`}
                      dangerouslySetInnerHTML={{ __html: slimeSvg(p.color, eventOf()) }}
                    />
                  ))}
                  {pins.length > 3 && <span className="map-more">+{pins.length - 3}</span>}
                </button>
              );
            })}
          </div>

          <svg className="map-svg map-names" viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
            {MAP_BUILDINGS.map((b) => (
              <Tag
                key={b.key}
                b={b}
                count={byBuilding.get(b.key)?.length ?? 0}
                on={picked === b.key}
                onPick={() => setPicked((p) => (p === b.key ? null : b.key))}
              />
            ))}
          </svg>
        </div>

        {pickedBuilding && (
          <div className="card map-card">
            <div className="map-card-head">
              <Thumb b={pickedBuilding} live={here.length > 0} />
              <div>
                <div className="map-card-name">{pickedBuilding.label}</div>
                <div className="map-card-sub">{here.length ? `${here.length}人がここに` : 'だれもいません'}</div>
              </div>
            </div>
            {here.map((p) => (
              <div className="friend" key={p.id}>
                <SelfOrAvatar pin={p} />
                <div className="fbody"><div className="fname">{p.name}</div></div>
              </div>
            ))}
          </div>
        )}

        {somewhere.length > 0 && (
          <>
            <div className="sec"><h3>キャンパスのどこか</h3><span>{somewhere.length}人</span></div>
            <div className="card">
              {somewhere.map((p) => (
                <div className="friend" key={p.id}>
                  <SelfOrAvatar pin={p} />
                  <div className="fbody">
                    <div className="fname">{p.name}</div>
                    <div className="fmeta">{p.best ? '建物の外にいる可能性があります' : '建物までは、ベストフレンド同士だと見えます'}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {!lc && (
          <div className="card map-empty">
            <p>「ポイント獲得（在校確認）」を押すと、いまキャンパスにいる人が地図に出ます。</p>
            <button className="btn btn-primary" onClick={() => void check()} disabled={checking}>
              {checking ? '確認しています…' : 'ここで確認する'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 自分はスライムと同じオレンジ、フレンドはいつものアバター。 */
function SelfOrAvatar({ pin }: { pin: Pin }) {
  if (!pin.self) return <Avatar userId={pin.id} name={pin.name} on />;
  return (
    <div className="av on" style={{ background: shade(selfColor(), 0.72), color: shade(selfColor(), -0.5) }}>
      <span className="ring" />あ
    </div>
  );
}

function Building({ b, count, on, onPick }: { b: MapBuilding; count: number; on: boolean; onPick(): void }) {
  const live = count > 0;
  if (b.onlyLive && !live) return null;
  return (
    <g
      className={`map-bld${live ? ' live' : ''}${on ? ' on' : ''}`}
      onClick={onPick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}
      aria-label={`${b.label}${live ? `・${count}人` : ''}`}
    >
      {live && b.lit && <image href={b.lit.href} x={b.lit.x} y={b.lit.y} width={b.lit.w} height={b.lit.h} />}
      {b.points
        ? <polygon className="map-hit" points={b.points} />
        : <rect className="map-hit" x={b.cx - b.tagW / 2} y={b.cy - TAG_H / 2} width={b.tagW} height={TAG_H} />}
    </g>
  );
}

/** 名前の札。スライムより手前に出すので、何人いても字が隠れず、押せる。読み上げは Building のほうで足りる */
function Tag({ b, count, on, onPick }: { b: MapBuilding; count: number; on: boolean; onPick(): void }) {
  if (b.onlyLive && !count) return null;
  return (
    <g className={`map-name${count ? ' live' : ''}${on ? ' on' : ''}`} onClick={onPick}>
      <rect x={b.cx - b.tagW / 2} y={b.cy - TAG_H / 2} width={b.tagW} height={TAG_H} rx={TAG_H / 2} />
      <text x={b.cx} y={b.cy + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={TAG_FONT} fontWeight="700">{b.tag}</text>
    </g>
  );
}

/** カードの左に出す、建物の小さな絵。字は入れない（長い名前がはみ出すため。名前はすぐ横に出る） */
function Thumb({ b, live }: { b: MapBuilding; live: boolean }) {
  const box = thumbBox(b);
  if (!box) return <span className="map-thumb map-thumb-none" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.4" /></svg>
    </span>;
  return (
    <svg className="map-thumb" viewBox={box} aria-hidden="true">
      <image href={MAP_IMAGE} width={MAP_W} height={MAP_H} />
      {live && b.lit && <image href={b.lit.href} x={b.lit.x} y={b.lit.y} width={b.lit.w} height={b.lit.h} />}
    </svg>
  );
}
