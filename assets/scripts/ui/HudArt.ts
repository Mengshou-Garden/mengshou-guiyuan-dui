import { Button, Color, Label, Node, Sprite, UITransform } from 'cc';
import { caption, group, hit, pic } from './LockedUI';

export type Rect = readonly [number, number, number, number];
export const ink = '#382617';
export const cream = '#FFF3D0';

export const animalNames: Readonly<Record<string, string>> = {
    rabbit: '兔子', monkey: '猴子', penguin: '企鹅', fox: '狐狸',
    giraffe: '长颈鹿', elephant: '大象', otter: '水獭',
};
export const vehicleNames: Readonly<Record<string, string>> = {
    bus: '普通巴士', cold: '冷藏车', tall: '高顶车', water: '水槽车',
};
export const faultNames: Readonly<Record<string, readonly [string, string]>> = {
    facility: ['设施不匹配', '换一辆具有队首动物所需设施的车。'],
    capacity: ['余座不足', '换一辆能坐下队首动物的车。'],
    blocked: ['通路被占', '先调走挡路的车辆，再点这辆车。'],
    noStop: ['车位已满', '点站内车辆续装，腾出停靠位。'],
};

export function plate(parent: Node, name: string, key: string, rect: Rect): Node {
    return pic(parent, name, 'uihud', key, ...rect);
}

export function words(parent: Node, name: string, rect: Rect, size: number, color = ink, bold = true): Label {
    return caption(parent, name, '', ...rect, size, { color, bold });
}

/** Static headings stay terse. These values are available to scene automation and inspectors. */
export function semantics(parent: Node, name: string): Label {
    const label = words(parent, name, [0, 0, 1, 1], 12);
    label.node.active = false;
    return label;
}

export function relocate(item: Node, rect: Rect): void {
    const [x, y, w, h] = rect;
    item.setPosition((x + w / 2) / 3 - 180, 320 - (y + h / 2) / 3);
    const scale = item.scale.x;
    item.getComponent(UITransform)!.setContentSize(w / (scale * 3), h / (scale * 3));
}

export function interactive(target: Node, enabled: boolean): void {
    target.getComponent(Button)!.interactable = enabled;
}

export function artShade(target: Node, enabled: boolean): void {
    target.getComponent(Sprite)!.color = enabled ? Color.WHITE : new Color(143, 140, 128);
}

export interface HudButton {
    root: Node;
    control: Node;
    title?: Label;
    normal: Node;
    disabled?: Node;
}

export function button(parent: Node, name: string, rect: Rect, run: () => void,
    art: string, text?: string, dim?: string, fontSize = 40): HudButton {
    const root = group(parent, name + 'Skin');
    const normal = plate(root, 'Normal', art, rect);
    const disabled = dim ? plate(root, 'Disabled', dim, rect) : undefined;
    const title = text !== undefined ? words(root, 'Caption', rect, fontSize, cream) : undefined;
    if (title) title.string = text!;
    const control = hit(parent, name, ...rect, run);
    return { root, control, normal, disabled, title };
}

export function showButton(button: HudButton, enabled: boolean, visible = true): void {
    button.root.active = visible;
    button.control.active = visible;
    if (button.disabled) {
        button.normal.active = enabled;
        button.disabled.active = !enabled;
    } else artShade(button.normal, enabled);
    if (button.title) button.title.color = new Color().fromHEX(enabled ? cream : '#DDD1BA');
    interactive(button.control, enabled);
}
