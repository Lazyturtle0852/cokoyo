# 地図の絵を描き直す道具

`src/field/campusMapImages/` の絵（下地 `base.webp` と、人がいるときのオレンジの建物）を作る。
形と位置は `src/field/campusMapData.ts`（© OpenStreetMap contributors）。高さ・窓・木の位置は推定。

```sh
npm i --no-save three@0 esbuild    # アプリの依存には入れない
node draw.mjs ../.. 24              # out/ に描く（ブラウザは手元の Chrome）
python3 cut.py ../../src/field      # 切り出す（Pillow と numpy が要る）。最後に出る表を campusMap.ts の BOXES に写す
```

`view.json` の範囲・傾きを変えたら、`campusMap.ts` の VIEW も同じ値にする。
