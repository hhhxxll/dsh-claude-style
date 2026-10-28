import type { FeatureManifest } from '../../core/feature'

export default {
  id: 'modelMenuFold',
  // After the model picker: the two are the same decision (the host's menu and
  // the skin's own), and a card the picker hands back is one this feature may
  // take over in the same pass.
  order: 81,
  contracts: ['shell.menu', 'shell.menu-group', 'shell.menu-group-heading'],
  /**
   * It acts on the host's own menu, which exists precisely while the skin's
   * picker is off. It also writes the provider order into the model directory
   * (features/model/provider-order.ts), which both menus read: that order is
   * the reader's own list kept in another plugin, so there is nothing for the
   * skin to switch off — a reader with no such list keeps the host's order.
   */
  ungated: '折叠宿主模型菜单里的供应商分组，并让两个模型菜单的供应商按另一个插件的清单排序；前者只在「重绘模型选择器」关闭时那个菜单才由宿主绘制，后者没有可关的东西（清单不在时不排序）',
  stylesheets: [{ file: 'model-menu-fold.css', rank: 261 }],
  cases: ['menu-fold'],
} satisfies FeatureManifest
