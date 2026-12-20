<script setup lang="ts">
/**
 * 开发期组件画廊（仅在 `import.meta.env.DEV` 下注册路由）。
 *
 * 作用：
 *   1. 让 Vite 真正编译全部 UI 组件（生产构建会产出该 chunk，从而在 CI 里
 *      捕获模板/编译错误）；
 *   2. 为视觉回归与人工走查提供一个可快速目检全部原子组件的页面；
 *   3. 承载 bits-ui → reka-ui 别名层的实测（Select 下拉宽度是否等于触发器宽度）。
 */
import { ref } from 'vue';
import {
  Button, Badge, Input, Label, Separator, Progress, Skeleton, Textarea,
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Dialog, DialogParts, AlertDialog, Sheet, DropdownMenu, Select, Popover,
  Tooltip, Tabs, Collapsible, Avatar, Table, Pagination, ViewToggle, Calendar,
} from '@/components/ui';
import type { ViewMode } from '@/components/ui';

const selectValue = ref('alpha');
const tabValue = ref('one');
const collapsibleOpen = ref(false);
const view = ref<'table' | 'kanban'>('table');
</script>

<template>
  <div class="space-y-10 p-8">
    <h1 class="text-2xl font-semibold">UI Component Gallery (dev only)</h1>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Button variants</h2>
      <div class="flex flex-wrap items-center gap-2">
        <Button>Default</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="link">Link</Button>
        <Button variant="destructive">Destructive</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button size="icon">I</Button>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Badge / Input / Label / Textarea</h2>
      <div class="flex flex-wrap items-center gap-2">
        <Badge>Default</Badge>
        <Badge variant="secondary">Secondary</Badge>
        <Badge variant="destructive">Destructive</Badge>
        <Badge variant="outline">Outline</Badge>
      </div>
      <div class="flex items-center gap-2">
        <Label for="gallery-input">Label</Label>
        <Input id="gallery-input" placeholder="Input" class="w-60" />
      </div>
      <Textarea placeholder="Textarea" class="w-60" />
      <Separator />
      <Progress :value="60" class="w-60" />
      <Skeleton class="h-6 w-40" />
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Card</h2>
      <Card class="w-96">
        <CardHeader>
          <CardTitle>Card title</CardTitle>
          <CardDescription>Card description</CardDescription>
        </CardHeader>
        <CardContent>Card content</CardContent>
      </Card>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Select (bits-compat alias check)</h2>
      <Select part="root" v-model="selectValue">
        <Select part="trigger" class="w-56">
          <span>{{ selectValue }}</span>
        </Select>
        <Select part="content">
          <Select part="item" value="alpha" label="Alpha" />
          <Select part="item" value="beta" label="Beta" />
          <Select part="item" value="gamma" label="Gamma" />
        </Select>
      </Select>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">DropdownMenu / Popover / Tooltip</h2>
      <div class="flex flex-wrap items-center gap-3">
        <DropdownMenu part="root">
          <DropdownMenu part="trigger" as-child>
            <Button variant="outline">Open menu</Button>
          </DropdownMenu>
          <DropdownMenu part="content">
            <DropdownMenu part="label">Label</DropdownMenu>
            <DropdownMenu part="separator" />
            <DropdownMenu part="item">Item one</DropdownMenu>
            <DropdownMenu part="item" variant="destructive">Item two</DropdownMenu>
          </DropdownMenu>
        </DropdownMenu>

        <Popover part="root">
          <Popover part="trigger" as-child>
            <Button variant="outline">Open popover</Button>
          </Popover>
          <Popover part="content">Popover content</Popover>
        </Popover>

        <Tooltip part="root">
          <Tooltip part="trigger" as-child>
            <Button variant="outline">Hover me</Button>
          </Tooltip>
          <Tooltip part="content">Tooltip content</Tooltip>
        </Tooltip>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Tabs / Collapsible / Avatar</h2>
      <Tabs part="root" v-model="tabValue">
        <Tabs part="list">
          <Tabs part="trigger" value="one">One</Tabs>
          <Tabs part="trigger" value="two">Two</Tabs>
        </Tabs>
        <Tabs part="content" value="one">Content one</Tabs>
        <Tabs part="content" value="two">Content two</Tabs>
      </Tabs>

      <Collapsible part="root" v-model:open="collapsibleOpen">
        <Collapsible part="trigger" class="border px-3 py-1.5">Toggle</Collapsible>
        <Collapsible part="content" class="border px-3 py-1.5">Collapsed content</Collapsible>
      </Collapsible>

      <Avatar part="root">
        <Avatar part="image" src="/user.png" />
        <Avatar part="fallback">AB</Avatar>
      </Avatar>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Table</h2>
      <Table part="root">
        <Table part="header">
          <Table part="row">
            <Table part="head">Name</Table>
            <Table part="head">Role</Table>
          </Table>
        </Table>
        <Table part="body">
          <Table part="row">
            <Table part="cell">Alice</Table>
            <Table part="cell">Admin</Table>
          </Table>
        </Table>
      </Table>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Pagination / ViewToggle / Calendar</h2>
      <Pagination :page="2" :limit="10" :total="120" />
      <ViewToggle :view="view" @onchange="(v: ViewMode) => (view = v)" />
      <Calendar />
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-medium">Dialog / AlertDialog / Sheet</h2>
      <div class="flex flex-wrap gap-2">
        <Dialog part="root">
          <Dialog part="trigger" as-child>
            <Button variant="outline">Dialog</Button>
          </Dialog>
          <Dialog part="content">
            <Dialog part="header">
              <Dialog part="title">Dialog title</Dialog>
              <Dialog part="description">Dialog description</Dialog>
            </Dialog>
            <Dialog part="footer">Dialog footer</Dialog>
          </Dialog>
        </Dialog>

        <AlertDialog part="root">
          <AlertDialog part="trigger" as-child>
            <Button variant="outline">AlertDialog</Button>
          </AlertDialog>
          <AlertDialog part="content">
            <AlertDialog part="header">
              <AlertDialog part="title">Alert title</AlertDialog>
              <AlertDialog part="description">Alert description</AlertDialog>
            </AlertDialog>
            <AlertDialog part="footer">
              <AlertDialog part="cancel">Cancel</AlertDialog>
              <AlertDialog part="action">OK</AlertDialog>
            </AlertDialog>
          </AlertDialog>
        </AlertDialog>

        <Sheet part="root">
          <Sheet part="trigger" as-child>
            <Button variant="outline">Sheet</Button>
          </Sheet>
          <Sheet part="content" side="right">
            <Sheet part="header">
              <Sheet part="title">Sheet title</Sheet>
              <Sheet part="description">Sheet description</Sheet>
            </Sheet>
          </Sheet>
        </Sheet>
      </div>
    </section>
  </div>
</template>
