import { useState, useEffect, useRef, useReducer, useCallback } from 'react'
import { renderPortraitSVG } from '../../src/portrait/render.js'
import { renderItemSVG } from '../../src/portrait/item-render.js'
import layers from '../../src/portrait/layers.json'
import itemLayers from '../../src/portrait/item-layers.json'
import lakeSparkleCast from '../../cast/lake-sparkle.json'
import armBackImg from './assets/arm-back.png'
import armPalmImg from './assets/arm-palm.png'
import enemyArmRaisedImg from './assets/enemy-arm-raised.png'
import enemyArmMidImg from './assets/enemy-arm-mid.png'
import enemyArmFinishedImg from './assets/enemy-arm-finished.png'

const C = { bg:'#170a21', panel:'#24112f', pink:'#ff6fb1', gold:'#ffd54a', teal:'#5ee6d6', cream:'#f6ead8', lavender:'#c9b3d6', dim:'#3a1a4d' }
const press = "'Press Start 2P', monospace"
const vt = "'VT323', monospace"
const scanlines = `repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0px,rgba(255,255,255,.025) 1px,transparent 1px,transparent 4px),${C.bg}`

const CHAR_HP = {
  'DOLLY MARCHETTI-WYNN': 5,
  'BUNNY VANDERKLEET': 2,
  'TAMSIN RUIZ': 3,
  'HOST CHAD BELLAMY-OKAFOR': 4,
}
const MALE_CHARS = new Set(['HOST CHAD BELLAMY-OKAFOR'])

function damageState(hp, maxHp) {
  if (hp <= 1) return 'blackeye'
  if (hp * 2 <= maxHp) return 'bruised'
  if (hp < maxHp) return 'flush'
  return 'none'
}

function zeroBody() { return { x:0, y:0, rot:0, vx:0, vy:0, vrot:0 } }

function springStep(b, K=0.1, D=0.72) {
  if (Math.abs(b.x)+Math.abs(b.y)+Math.abs(b.rot)+Math.abs(b.vx)+Math.abs(b.vy)+Math.abs(b.vrot) < 0.01) return b
  return {
    x:    b.x + b.vx,
    y:    b.y + b.vy,
    rot:  b.rot + b.vrot,
    vx:   (b.vx - b.x * K) * D,
    vy:   (b.vy - b.y * K) * D,
    vrot: (b.vrot - b.rot * K) * D,
  }
}

// Free physics: gravity + drag, no spring attractor
function freeStep(b, gravity=0.32, drag=0.97, rotDrag=0.94) {
  return {
    ...b,
    x:    b.x + b.vx,
    y:    b.y + b.vy,
    rot:  b.rot + b.vrot,
    vx:   b.vx * drag,
    vy:   b.vy + gravity,
    vrot: b.vrot * rotDrag,
  }
}

function addImpulse(b, vx, vy, vrot) {
  return { ...b, vx:b.vx+vx, vy:b.vy+vy, vrot:b.vrot+vrot }
}

const CHAR_SPEED = {
  'BUNNY VANDERKLEET':        { min: 40,  range: 50  },  // fast
  'TAMSIN RUIZ':              { min: 70,  range: 80  },  // medium
  'DOLLY MARCHETTI-WYNN':     { min: 100, range: 120 },  // slow
  'HOST CHAD BELLAMY-OKAFOR': { min: 130, range: 160 },  // very slow
}
function randEnemyTimer(charName) {
  const s = CHAR_SPEED[charName] ?? { min: 90, range: 150 }
  return s.min + Math.floor(Math.random() * s.range)
}

// ── Sprite data ───────────────────────────────────────────────────────────────

const BODY_RECTS = [
  [4, 0, 8, 3, '$outfit'],  // top-center fill — closes gap between portrait and body
  [0, 2, 3, 5, '$skin'],
  [0, 2, 3, 1, '$outfit'],
  [13,2, 3, 5, '$skin'],
  [13,2, 3, 1, '$outfit'],
  [3, 3,10, 4, '$outfit'],
  [5, 4, 6, 2, '$accent'],
  [3, 7,10, 1, '$accent'],
  [2, 8,12, 3, '$outfit'],
  [1,11,14, 3, '$outfit'],
  [0,14,16, 2, '$outfit'],
]
// Inner dark triangle for male chars = V-stance trouser legs
const LEGS_OVERLAY = [
  [7,11, 2, 1, '#170a21'],
  [6,12, 4, 1, '#170a21'],
  [5,13, 6, 1, '#170a21'],
  [4,14, 8, 2, '#170a21'],
]

const CHAIR_RECTS = [
  [1, 0, 2,10, '#ffd54a'],
  [1, 0,10, 2, '#ffd54a'],
  [1, 5, 9, 1, '#c9b3d6'],
  [1, 9,12, 3, '#ff6fb1'],
  [1, 9,12, 1, '#ffd54a'],
  [1,12, 2, 4, '#ffd54a'],
  [11,12, 2, 4, '#ffd54a'],
  [2,14, 9, 1, '#c9b3d6'],
]

const TABLE_RECTS = [
  [0, 5,16, 2, '#ffd54a'],
  [0, 5,16, 1, '#f6ead8'],
  [2, 7, 2, 9, '#c9b3d6'],
  [12,7, 2, 9, '#c9b3d6'],
  [2,11,12, 1, '#ffd54a'],
  [5, 1, 3, 4, '#5ee6d6'],
  [6, 1, 1, 3, '#170a21'],
  [4, 0, 5, 1, '#ff6fb1'],
  [10,2, 2, 3, '#ff6fb1'],
  [10,1, 2, 1, '#ffd54a'],
]

// ── Render helpers ────────────────────────────────────────────────────────────

function resolveRects(rects, look) {
  return rects.map(([x,y,w,h,f]) => [x,y,w,h, f.startsWith('$') ? look[f.slice(1)] : f])
}
function rectsToSVG(rects, vbW, vbH, pxW, pxH) {
  const body = rects.map(([x,y,w,h,f]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxW}" height="${pxH}" viewBox="0 0 ${vbW} ${vbH}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`
}
// Right arm rects are indices 3+4 in BODY_RECTS ([13,2,3,5] skin + [13,2,3,1] outfit)
function renderBodySVG(look, size, isMale, hideRightArm = false) {
  const base = hideRightArm ? BODY_RECTS.filter((_,i) => i !== 3 && i !== 4) : BODY_RECTS
  const rects = [...resolveRects(base, look), ...(isMale ? LEGS_OVERLAY : [])]
  return rectsToSVG(rects, 16, 16, size, size)
}
function renderPropSVG(rects, size) { return rectsToSVG(rects, 16, 16, size, size) }

// ── UI helpers ────────────────────────────────────────────────────────────────

function HpPips({ hp, max, color }) {
  return (
    <div style={{ display:'flex', gap:4 }}>
      {Array.from({ length:max }, (_,i) => (
        <div key={i} style={{ width:14, height:14, background: i<hp ? color : C.dim, border:`2px solid ${color}`, flexShrink:0 }} />
      ))}
    </div>
  )
}

// ── Game state ────────────────────────────────────────────────────────────────

function newGS(maxEnemyHp, charName) {
  return {
    phase: 'IDLE',
    enemyHp: maxEnemyHp, playerHp: 3,
    charge: 0, phaseTimer: 0,
    enemyTimer: randEnemyTimer(charName),
    enemyArmPhase: 'hidden',  // 'hidden' | 'raised' | 'mid' | 'finished'
    enemyArmTimer: 0,
    ragdoll: false, ragdollTimer: 0,
    flashAlpha: 0, flashColor: C.pink,
    slapCount: 0, enemySlapCount: 0,
    chairCollided: false,
    torso: zeroBody(),
    neck: { a: 0, va: 0 },
    hip:  { a: 0, va: 0 },
    chair:  { rot:0, vrot:0, fallen:false },
    table:  { rot:0, vrot:0 },
    glass:       { ax:0, ay:0, rot:0, vx:0, vy:0, vrot:0, free:false, gone:false },
    playerGlass: { ax:0, ay:0, rot:-15, vx:0, vy:0, vrot:0, free:false, gone:false },
  }
}

// ── CharPicker ────────────────────────────────────────────────────────────────

function CharPicker({ chars, selected, onSelect, onFight, onBack }) {
  return (
    <div style={{ background:scanlines, minHeight:'100dvh', padding:'24px 16px', paddingBottom:'max(24px, env(safe-area-inset-bottom, 24px))', display:'flex', flexDirection:'column', gap:14, maxWidth:600, margin:'0 auto' }}>
      <div style={{ fontFamily:press, fontSize:12, color:C.pink, lineHeight:1.8 }}>SLAP FIGHT!</div>
      <div style={{ fontFamily:press, fontSize:8, color:C.lavender }}>CHOOSE YOUR OPPONENT</div>
      <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
        {chars.map(([name, def], i) => {
          const hp    = CHAR_HP[name] ?? 3
          const isSel = selected === i
          const svg   = renderPortraitSVG(layers, def.look, { size:72, label:name })
          return (
            <button key={name} onClick={() => onSelect(i)}
              style={{ display:'flex', gap:14, alignItems:'center', background: isSel ? C.dim : C.panel, border:`3px solid ${isSel ? C.gold : C.pink}`, padding:'12px 14px', cursor:'pointer', textAlign:'left', minHeight:60, touchAction:'manipulation' }}>
              <div style={{ lineHeight:0, flexShrink:0 }} dangerouslySetInnerHTML={{ __html:svg }} />
              <div style={{ flex:1 }}>
                <div style={{ fontFamily:press, fontSize:7, color: isSel ? C.gold : C.pink, marginBottom:6, lineHeight:1.6 }}>{name}</div>
                <div style={{ fontFamily:vt, fontSize:20, color:C.lavender }}>{'♥'.repeat(hp)}{'♡'.repeat(Math.max(0,6-hp))}</div>
              </div>
            </button>
          )
        })}
      </div>
      <button onClick={onFight} style={{ fontFamily:press, fontSize:12, padding:'18px', background:C.pink, color:C.bg, border:'none', cursor:'pointer', minHeight:56, touchAction:'manipulation' }}>FIGHT!</button>
      <button onClick={onBack}  style={{ fontFamily:press, fontSize:9,  padding:'14px', background:C.dim, color:C.lavender, border:`2px solid ${C.lavender}`, cursor:'pointer', minHeight:48, touchAction:'manipulation' }}>◄ BACK</button>
    </div>
  )
}

// ── Arena ─────────────────────────────────────────────────────────────────────

function Arena({ charName, charDef, onBack }) {
  const maxEnemyHp = CHAR_HP[charName] ?? 3
  const isMale     = MALE_CHARS.has(charName)
  const gs         = useRef(newGS(maxEnemyHp, charName))
  const [, forceUpdate] = useReducer(n => n+1, 0)
  const arenaRef   = useRef(null)

  const vw          = typeof window !== 'undefined' ? window.innerWidth : 390
  const arenaW      = Math.min(vw, 600)                  // container maxWidth 600 — arm must stay inside
  const portraitSize = Math.min(192, Math.floor(vw * 0.44))
  const bodySize     = Math.round(portraitSize * 0.62)
  const propSize     = Math.round(portraitSize * 0.46)
  const armH         = Math.round(portraitSize * 1.4)    // portrait height
  const armW         = Math.round(armH * 9 / 16)         // PNG aspect 9:16
  const armPivotX    = Math.round(arenaW * 0.60)         // pivot ~60% from left (right of center)
  const glassSize    = Math.round(portraitSize * 0.22)
  const glassAx      = -Math.round(portraitSize * 0.26)
  const glassAy      =  Math.round(portraitSize * 0.37)

  const charHeight = portraitSize + bodySize

  const glassOffRef = useRef({ ax: glassAx, ay: glassAy })
  const metricsRef  = useRef({ chairX: -100 })
  glassOffRef.current      = { ax: glassAx, ay: glassAy }
  metricsRef.current.chairX = -(Math.round(portraitSize/2) + Math.round(propSize/2) + 8)
  metricsRef.current.charH  = charHeight

  const startCharge = useCallback(() => {
    if (gs.current.phase !== 'IDLE') return
    gs.current.phase = 'CHARGING'
  }, [])

  const releaseCharge = useCallback(() => {
    const g = gs.current
    if (g.phase !== 'CHARGING') return
    const power   = g.charge
    const hitLand = power > 0.25

    g.torso      = addImpulse(g.torso, -18 - power*28, -12 - power*16, -(1 + power*3))
    g.neck.va   -= (3 + power * 5)   // head snaps back
    g.hip.va    += (2 + power * 4)   // legs lag = hip rotates forward
    g.ragdoll    = true
    g.ragdollTimer = 130
    g.table.vrot += 0.3 + power * 0.5

    if (!g.glass.gone && !g.glass.free) {
      g.glass.free  = true
      g.glass.ax    = glassOffRef.current.ax
      g.glass.ay    = glassOffRef.current.ay
      g.glass.vx    = -2 - power * 6
      g.glass.vy    = -7 - power * 5
      g.glass.vrot  = -(0.5 + power * 1.5)
    }

    if (hitLand) {
      g.enemyHp    = Math.max(0, g.enemyHp - 1)
      g.flashAlpha = 0.4
      g.flashColor = C.pink
    }
    g.enemyArmPhase = 'hidden'  // slap interrupts enemy wind-up
    g.slapCount++
    g.charge     = 0
    g.phase      = g.enemyHp <= 0 ? 'WIN' : 'HIT_FX'
    g.phaseTimer = 90
    g.enemyTimer = randEnemyTimer(charName)
    forceUpdate()
  }, [])

  const enemySlap = useCallback(() => {
    const g = gs.current
    g.playerHp   = Math.max(0, g.playerHp - 1)
    g.charge     = 0
    g.flashAlpha = 0.55
    g.flashColor = '#ff2222'
    g.enemySlapCount++

    if (!g.playerGlass.gone && !g.playerGlass.free && arenaRef.current) {
      const rect = arenaRef.current.getBoundingClientRect()
      g.playerGlass.free  = true
      g.playerGlass.ax    = -(rect.width  * 0.38)
      g.playerGlass.ay    =   rect.height * 0.32
      g.playerGlass.vx    = 7 + Math.random() * 5
      g.playerGlass.vy    = -16 - Math.random() * 8
      g.playerGlass.vrot  = 4 + Math.random() * 3
    }

    g.enemyArmPhase = 'mid'
    g.enemyArmTimer = 10
    g.phase      = g.playerHp <= 0 ? 'LOSE' : 'ENEMY_SLAP'
    g.phaseTimer = 60
    g.enemyTimer = randEnemyTimer(charName)
  }, [])

  useEffect(() => {
    const down = e => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); startCharge() } }
    const up   = e => { if (e.code === 'Space') releaseCharge() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup',   up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [startCharge, releaseCharge])

  useEffect(() => {
    let raf
    const tick = () => {
      const g    = gs.current
      const cX   = metricsRef.current.chairX
      const charH = metricsRef.current.charH || 300

      // Neck pendulum — always active, springs back to 0
      g.neck.va = (g.neck.va - g.neck.a * 0.08) * 0.86
      g.neck.a += g.neck.va

      // Hip pendulum — always active
      g.hip.va = (g.hip.va - g.hip.a * 0.06) * 0.88
      g.hip.a += g.hip.va

      // Torso — gravity + drag during ragdoll, spring snap-back after
      if (g.ragdoll) {
        g.torso = freeStep(g.torso)
        // Floor = resting y (0) — enemy can't fall below their starting position
        if (g.torso.y > 0) {
          g.torso.y    = 0
          g.torso.vy   = -g.torso.vy * 0.22
          g.torso.vx  *= 0.55
          g.torso.vrot *= 0.4
          g.neck.va   -= g.torso.vy * 0.4  // neck whips on landing
        }
        if (--g.ragdollTimer <= 0) g.ragdoll = false
      } else {
        g.torso = springStep(g.torso, 0.1, 0.72)
      }

      // Chair collision — torso flies left into chair
      if (!g.chairCollided && g.torso.x < cX && g.torso.vx < -1) {
        g.chairCollided = true
        g.chair.vrot   -= (2.5 + Math.abs(g.torso.vx) * 0.5)
        g.torso.vx     *= -0.1
      }

      // Chair — stays fallen past 70°
      if (g.chair.fallen || Math.abs(g.chair.rot) > 70) {
        g.chair.fallen = true
        g.chair = { ...g.chair, rot: g.chair.rot + g.chair.vrot, vrot: g.chair.vrot * 0.82 }
      } else if (Math.abs(g.chair.rot) > 0.01 || Math.abs(g.chair.vrot) > 0.01) {
        g.chair = { ...g.chair, rot: g.chair.rot + g.chair.vrot, vrot: (g.chair.vrot - g.chair.rot * 0.07) * 0.78 }
      }

      // Table — springs back
      if (Math.abs(g.table.rot) > 0.01 || Math.abs(g.table.vrot) > 0.01)
        g.table = { rot: g.table.rot + g.table.vrot, vrot: (g.table.vrot - g.table.rot * 0.08) * 0.75 }

      // Enemy glass
      if (g.glass.free && !g.glass.gone) {
        g.glass.vy += 0.35; g.glass.ax += g.glass.vx; g.glass.ay += g.glass.vy
        g.glass.rot += g.glass.vrot; g.glass.vx *= 0.98
        if (g.glass.ay > 320) g.glass.gone = true
      }

      // Player off-hand glass
      if (g.playerGlass.free && !g.playerGlass.gone) {
        g.playerGlass.vy += 0.45; g.playerGlass.ax += g.playerGlass.vx; g.playerGlass.ay += g.playerGlass.vy
        g.playerGlass.rot += g.playerGlass.vrot; g.playerGlass.vx *= 0.97
        if (Math.abs(g.playerGlass.ay) > 500 || Math.abs(g.playerGlass.ax) > 600) g.playerGlass.gone = true
      }

      if (g.flashAlpha > 0) g.flashAlpha = Math.max(0, g.flashAlpha - 0.028)
      if (g.phase === 'CHARGING') g.charge = Math.min(1, g.charge + 1/150)

      if (g.phase === 'HIT_FX' || g.phase === 'ENEMY_SLAP') {
        if (--g.phaseTimer <= 0) { g.phase = 'IDLE'; g.chairCollided = false; g.enemyTimer = randEnemyTimer(charName) }
      }

      if (g.phase === 'IDLE' || g.phase === 'CHARGING') {
        if (--g.enemyTimer <= 0) enemySlap()
        // raise arm when timer enters warn window
        if (g.enemyArmPhase === 'hidden' && g.enemyTimer < 45) g.enemyArmPhase = 'raised'
        // lower arm if timer somehow resets without slapping
        if (g.enemyArmPhase === 'raised' && g.enemyTimer >= 45) g.enemyArmPhase = 'hidden'
      }
      // arm swing phases
      if (g.enemyArmPhase === 'mid' && --g.enemyArmTimer <= 0) {
        g.enemyArmPhase = 'finished'; g.enemyArmTimer = 28
      }
      if (g.enemyArmPhase === 'finished' && --g.enemyArmTimer <= 0) {
        g.enemyArmPhase = 'hidden'
      }

      forceUpdate()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [enemySlap])

  const g          = gs.current
  const damage     = damageState(g.enemyHp, maxEnemyHp)
  const warnLevel  = (g.phase === 'IDLE' || g.phase === 'CHARGING') && g.enemyTimer < 45
  const enemyMood  = g.phase === 'HIT_FX' ? 'surprised' : g.phase === 'ENEMY_SLAP' ? 'angry' : g.enemyTimer < 45 ? 'angry' : 'smug'
  const inHit      = g.phase === 'HIT_FX'
  const inEnemyHit = g.phase === 'ENEMY_SLAP'

  // Enemy arm — shoulder derived from BODY_RECTS right arm (x=13/16, y=2/16 of bodySize)
  // Each sprite has its own shoulder anchor fraction (measured from pixel scan)
  const eArmSize = Math.round(portraitSize * 1.10)
  const eShoulderX = g.torso.x + bodySize * 5/16
  const eShoulderY = g.torso.y - charHeight/2 + portraitSize - 2 + bodySize * 2/16
  const eArmAnchors = {
    raised:   [0.239, 0.686],
    mid:      [0.112, 0.250],
    finished: [0.856, 0.271],
  }
  const [eAncX, eAncY] = eArmAnchors[g.enemyArmPhase] ?? [0.25, 0.80]
  const eArmLeft = Math.round(eShoulderX - eArmSize * eAncX)
  const eArmTop  = Math.round(eShoulderY - eArmSize * eAncY)
  const eArmSrc  = g.enemyArmPhase === 'raised' ? enemyArmRaisedImg : g.enemyArmPhase === 'mid' ? enemyArmMidImg : enemyArmFinishedImg
  const isActive   = g.phase !== 'WIN' && g.phase !== 'LOSE'

  const portraitSvg = renderPortraitSVG(layers, charDef.look, { size:portraitSize, damage, mood:enemyMood, label:charName })
  const bodySvg     = renderBodySVG(charDef.look, bodySize, isMale, g.enemyArmPhase !== 'hidden')
  const glassSvg    = renderItemSVG(itemLayers, { base:'glass', color:'cream', accent:'none' }, { size:glassSize })
  const chairSvg    = renderPropSVG(CHAIR_RECTS, propSize)
  const tableSvg    = renderPropSVG(TABLE_RECTS, propSize)

  const playerArmStyle = {
    position:'absolute',
    left: armPivotX - Math.round(armW / 2),
    bottom: -Math.round(armH * 0.30),          // must be >= (armW/2)*sin(45°) so rotated corners never breach arena bottom
    width: armW, height: armH,
    pointerEvents:'none',
    transformOrigin:'50% 100%',                // pivot at bottom-center of arm div
    ...(!inHit && {
      // 0° = straight up. +° = CW = tilt right (NE). Idle: 20°. Charge: 45° (NE, fully cocked).
      transform:`rotate(${g.phase==='CHARGING' ? 45 : 20}deg)`,
      transition:'transform 0.18s ease-out',
    }),
  }

  return (
    <div style={{ background:scanlines, height:'100dvh', display:'flex', flexDirection:'column', maxWidth:600, margin:'0 auto', userSelect:'none', overflow:'hidden', touchAction:'none' }}>

      {/* HP row */}
      <div style={{ padding:'10px 14px', borderBottom:`3px solid ${C.pink}`, display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
        <div>
          <div style={{ fontFamily:press, fontSize:7, color:C.teal, marginBottom:5 }}>YOU</div>
          <HpPips hp={g.playerHp} max={3} color={C.teal} />
        </div>
        <div style={{ fontFamily:press, fontSize:7, color: warnLevel ? C.pink : C.lavender, textAlign:'center', transition:'color .2s' }}>
          {warnLevel ? '!! INCOMING !!' : charName.split(' ')[0]}
        </div>
        <div style={{ textAlign:'right' }}>
          <div style={{ fontFamily:press, fontSize:7, color:C.pink, marginBottom:5 }}>ENEMY</div>
          <HpPips hp={g.enemyHp} max={maxEnemyHp} color={C.pink} />
        </div>
      </div>

      {/* Arena */}
      <div ref={arenaRef} style={{ position:'relative', flex:1, overflow:'hidden', minHeight:0, touchAction:'none' }}>

        {/* Chair — left of character */}
        <div style={{
          position:'absolute',
          right:`calc(50% + ${Math.round(portraitSize/2) + 4}px)`,
          top:'50%',
          transform:`translateY(${Math.round(charHeight*0.08)}px) rotate(${g.chair.rot}deg)`,
          transformOrigin:'50% 100%',
        }} dangerouslySetInnerHTML={{ __html:chairSvg }} />

        {/* Table — right of character */}
        <div style={{
          position:'absolute',
          left:`calc(50% + ${Math.round(portraitSize/2) + 4}px)`,
          top:'50%',
          transform:`translateY(${Math.round(charHeight*0.08)}px) rotate(${g.table.rot}deg)`,
          transformOrigin:'50% 100%',
        }} dangerouslySetInnerHTML={{ __html:tableSvg }} />

        {/* Enemy — 3-segment ragdoll: torso moves, head bobbles at neck, legs flop at hip */}
        <div style={{
          position:'absolute', left:'50%', top:'50%',
          transform:`translate(-50%,-50%) translate(${g.torso.x}px,${g.torso.y}px) rotate(${g.torso.rot}deg)`,
          transformOrigin:'center bottom', transition:'none',
          display:'flex', flexDirection:'column', alignItems:'center',
        }}>
          {/* Head — neck pivot at bottom of portrait */}
          <div style={{
            transformOrigin:'50% 100%',
            transform:`rotate(${g.neck.a}deg)`,
            lineHeight:0, flexShrink:0,
          }} dangerouslySetInnerHTML={{ __html:portraitSvg }} />
          {/* Body — hip pivot ~35% down into body sprite */}
          <div style={{
            marginTop:-2,
            transformOrigin:`50% ${Math.round(bodySize * 0.35)}px`,
            transform:`rotate(${g.hip.a}deg)`,
            lineHeight:0, flexShrink:0,
          }} dangerouslySetInnerHTML={{ __html:bodySvg }} />
        </div>

        {/* Enemy wine glass */}
        {!g.glass.gone && (
          <div style={{
            position:'absolute',
            left:  g.glass.free ? `calc(50% + ${g.glass.ax}px)` : `calc(50% + ${glassAx}px)`,
            top:   g.glass.free ? `calc(50% + ${g.glass.ay}px)` : `calc(50% + ${glassAy}px)`,
            transform:`translate(-50%,-50%) rotate(${g.glass.rot}deg)`, transition:'none',
          }} dangerouslySetInnerHTML={{ __html:glassSvg }} />
        )}

        {/* Player off-hand glass — bottom-left, flies dramatically on enemy hit */}
        {!g.playerGlass.gone && (
          <div style={{
            position:'absolute',
            left:   g.playerGlass.free ? `calc(50% + ${g.playerGlass.ax}px)` : '14%',
            top:    g.playerGlass.free ? `calc(50% + ${g.playerGlass.ay}px)` : undefined,
            bottom: g.playerGlass.free ? undefined : '16%',
            transform:`translate(-50%,-50%) rotate(${g.playerGlass.rot}deg)`,
            transition:'none', pointerEvents:'none',
          }} dangerouslySetInnerHTML={{ __html:glassSvg }} />
        )}

        {/* Warning ring */}
        {warnLevel && (
          <div style={{
            position:'absolute', left:'50%', top:'50%',
            width:portraitSize+10, height:charHeight+10,
            marginLeft:-(portraitSize+10)/2, marginTop:-(charHeight+10)/2,
            transform:`translate(${g.torso.x}px,${g.torso.y}px)`,
            border:`3px solid ${C.pink}`, pointerEvents:'none',
            animation:'warnPulse .35s ease-in-out infinite alternate',
          }} />
        )}

        {/* Enemy arm — shoulder pixel anchored to BODY_RECTS right arm position */}
        {g.enemyArmPhase !== 'hidden' && (
          <div style={{
            position:'absolute',
            left: `calc(50% + ${eArmLeft}px)`,
            top:  `calc(50% + ${eArmTop}px)`,
            width: eArmSize, height: eArmSize,
            pointerEvents:'none', zIndex:2,
          }}>
            <img src={eArmSrc} alt="" style={{ width:'100%', height:'100%', objectFit:'contain', imageRendering:'pixelated' }} />
          </div>
        )}

        {/* Player slap arm — transparent PNG sprites */}
        <div key={`arm-${g.slapCount}`} className={inHit ? 'arm-swing' : ''} style={playerArmStyle}>
          <img className="arm-layer-back" src={armBackImg} alt="" style={{ position:'absolute', top:0, left:0, width:'100%', height:'100%', objectFit:'fill', imageRendering:'pixelated' }} />
          <img className="arm-layer-palm" src={armPalmImg} alt="" style={{ position:'absolute', top:0, left:0, width:'100%', height:'100%', objectFit:'fill', imageRendering:'pixelated', transform:`translateY(${Math.round(armH * 0.12)}px)` }} />
        </div>


        {/* Screen flash */}
        {g.flashAlpha > 0.01 && (
          <div style={{ position:'absolute', inset:0, background:g.flashColor, opacity:g.flashAlpha, pointerEvents:'none' }} />
        )}

        {(g.phase === 'WIN' || g.phase === 'LOSE') && (
          <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(23,10,33,.78)' }}>
            <div style={{ fontFamily:press, fontSize:14, color: g.phase==='WIN' ? C.gold : C.lavender, textAlign:'center', lineHeight:2 }}>
              {g.phase==='WIN' ? '✦ YOU WIN ✦' : '✗ YOU LOSE ✗'}
            </div>
          </div>
        )}

        {inEnemyHit && (
          <div style={{ position:'absolute', top:'10%', left:0, right:0, textAlign:'center', fontFamily:press, fontSize:10, color:C.pink, textShadow:`0 0 8px ${C.bg}` }}>
            !! SHE GOT YOU !!
          </div>
        )}
      </div>

      {/* Controls */}
      <div style={{ flexShrink:0, padding:'10px 14px', paddingBottom:'max(14px, env(safe-area-inset-bottom, 14px))', borderTop:`3px solid ${C.dim}` }}>
        {isActive ? (
          <>
            <div style={{ height:20, background:C.dim, border:`3px solid ${C.gold}`, marginBottom:10, position:'relative', overflow:'hidden' }}>
              <div style={{ position:'absolute', top:0, left:0, bottom:0, width:`${g.charge*100}%`, background: g.charge>0.85 ? '#ff4422' : g.charge>0.5 ? C.gold : C.pink, transition:'background .1s' }} />
              <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontFamily:press, fontSize:7, color:C.bg, opacity:0.8 }}>
                POWER {g.phase==='CHARGING' ? `${Math.round(g.charge*100)}%` : ''}
              </div>
            </div>
            <div
              onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); startCharge() }}
              onPointerUp={releaseCharge} onPointerCancel={releaseCharge}
              style={{
                background: g.phase==='CHARGING' ? C.dim : C.panel,
                border:`3px solid ${g.phase==='CHARGING' ? C.gold : warnLevel ? '#ff4422' : C.pink}`,
                padding:'0 20px', display:'flex', alignItems:'center', justifyContent:'center',
                fontFamily:press, fontSize:10, color: g.phase==='CHARGING' ? C.gold : C.pink,
                cursor:'pointer', touchAction:'none', minHeight:72, WebkitUserSelect:'none',
                transition:'background .08s, border-color .15s',
              }}>
              {g.phase==='CHARGING' ? '▶ RELEASE TO SLAP ◀' : 'HOLD TO CHARGE'}
            </div>
          </>
        ) : (
          <div style={{ display:'flex', gap:10 }}>
            <button onClick={() => { gs.current = newGS(maxEnemyHp, charName); forceUpdate() }}
              style={{ flex:1, fontFamily:press, fontSize:9, padding:'16px', background:C.pink, color:C.bg, border:'none', cursor:'pointer', minHeight:56, touchAction:'manipulation' }}>
              REMATCH
            </button>
            <button onClick={() => onBack(g.phase === 'WIN' ? 'won' : 'lost')}
              style={{ flex:1, fontFamily:press, fontSize:9, padding:'16px', background:C.dim, color:C.lavender, border:`2px solid ${C.lavender}`, cursor:'pointer', minHeight:56, touchAction:'manipulation' }}>
              ◄ BACK
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default function SlapFight({ onBack, initialChar = null, castChars = null }) {
  const defaultChars = Object.entries(lakeSparkleCast.characters)
  const chars = castChars ?? defaultChars
  const initialIdx = initialChar ? Math.max(0, chars.findIndex(([n]) => n === initialChar)) : 0
  const [selected, setSelected] = useState(initialIdx)
  const [fighting, setFighting] = useState(!!initialChar)
  const [charName, charDef] = chars[selected]
  if (!fighting) return <CharPicker chars={chars} selected={selected} onSelect={setSelected} onFight={() => setFighting(true)} onBack={() => onBack('quit')} />
  return <Arena key={charName} charName={charName} charDef={charDef} onBack={(outcome) => onBack(outcome ?? 'quit', charName)} />
}
