import type { FighterState, TacticalMap, Vec2 } from '../types';

const MINIMAP_SIZE = 160;
const DOT_RADIUS = 3;
const DIRECTION_LINE_LEN = 7;

export class MinimapRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly map: TacticalMap;
  private readonly scaleX: number;
  private readonly scaleZ: number;
  private readonly offsetX: number;
  private readonly offsetZ: number;

  public constructor(canvas: HTMLCanvasElement, map: TacticalMap) {
    canvas.width = MINIMAP_SIZE;
    canvas.height = MINIMAP_SIZE;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('MinimapRenderer: failed to get 2D canvas context');
    }
    this.ctx = ctx;
    this.map = map;

    const worldW = map.bounds.maxX - map.bounds.minX;
    const worldH = map.bounds.maxZ - map.bounds.minZ;
    const padding = 6;
    const drawSize = MINIMAP_SIZE - padding * 2;

    this.scaleX = drawSize / worldW;
    this.scaleZ = drawSize / worldH;
    this.offsetX = padding - map.bounds.minX * this.scaleX;
    this.offsetZ = padding - map.bounds.minZ * this.scaleZ;
  }

  public render(playerPos: Vec2, playerYaw: number, bots: readonly FighterState[]): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    // Background
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#0a0d12';
    ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
    ctx.globalAlpha = 1;

    this.drawBounds();
    this.drawWalls();
    this.drawBots(bots);
    this.drawPlayer(playerPos, playerYaw);
  }

  private toCanvas(worldX: number, worldZ: number): [number, number] {
    return [
      Math.round(worldX * this.scaleX + this.offsetX),
      Math.round(worldZ * this.scaleZ + this.offsetZ)
    ];
  }

  private drawBounds(): void {
    const ctx = this.ctx;
    const [x0, z0] = this.toCanvas(this.map.bounds.minX, this.map.bounds.minZ);
    const [x1, z1] = this.toCanvas(this.map.bounds.maxX, this.map.bounds.maxZ);

    ctx.strokeStyle = 'rgba(120,245,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, z0 + 0.5, x1 - x0, z1 - z0);
  }

  private drawWalls(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#3a4455';

    for (const wall of this.map.walls) {
      const [x0, z0] = this.toCanvas(wall.xMin, wall.zMin);
      const [x1, z1] = this.toCanvas(wall.xMax, wall.zMax);
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);

      ctx.strokeStyle = '#5a6680';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, z0 + 0.5, x1 - x0 - 1, z1 - z0 - 1);
    }
  }

  private drawBots(bots: readonly FighterState[]): void {
    const ctx = this.ctx;

    for (const bot of bots) {
      const [cx, cz] = this.toCanvas(bot.position.x, bot.position.z);
      ctx.fillStyle = bot.alive ? '#ff3333' : '#555566';
      ctx.beginPath();
      ctx.arc(cx, cz, DOT_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      if (bot.alive) {
        ctx.strokeStyle = '#ff8888';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  private drawPlayer(pos: Vec2, yaw: number): void {
    const ctx = this.ctx;
    const [cx, cz] = this.toCanvas(pos.x, pos.z);

    // Direction line
    const dx = Math.cos(yaw) * DIRECTION_LINE_LEN;
    const dz = Math.sin(yaw) * DIRECTION_LINE_LEN;
    ctx.strokeStyle = '#78f5ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cz);
    ctx.lineTo(cx + dx, cz + dz);
    ctx.stroke();

    // Player dot
    ctx.fillStyle = '#78f5ff';
    ctx.beginPath();
    ctx.arc(cx, cz, DOT_RADIUS + 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
