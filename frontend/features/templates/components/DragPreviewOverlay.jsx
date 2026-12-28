'use client';

import { Card, Space, Tag, Typography } from 'antd';
import {
  AlignLeftOutlined,
  BorderOutlined,
  CodeOutlined,
  ColumnHeightOutlined,
  FontSizeOutlined,
  HolderOutlined,
  LayoutOutlined,
  MinusOutlined,
  PictureOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import { BLOCK_TYPES } from '../constants/blockCatalog';
import BlockPreviewRenderer from './BlockPreviewRenderer';

const ICON_MAP = {
  FontSizeOutlined: <FontSizeOutlined />,
  AlignLeftOutlined: <AlignLeftOutlined />,
  PictureOutlined: <PictureOutlined />,
  BorderOutlined: <BorderOutlined />,
  MinusOutlined: <MinusOutlined />,
  ColumnHeightOutlined: <ColumnHeightOutlined />,
  ShareAltOutlined: <ShareAltOutlined />,
  CodeOutlined: <CodeOutlined />,
};

export default function DragPreviewOverlay({ activeDrag, designJson }) {
  if (!activeDrag) return null;

  if (activeDrag.kind === 'palette-block') {
    const meta = BLOCK_TYPES.find((item) => item.type === activeDrag.blockType);
    return (
      <Card
        size="small"
        style={{
          width: 200,
          borderColor: '#4F46E5',
          borderWidth: 2,
          opacity: 0.95,
          cursor: 'grabbing',
        }}
      >
        <Space size="small">
          <HolderOutlined />
          {meta ? ICON_MAP[meta.iconKey] : null}
          <Typography.Text strong>{meta?.label || activeDrag.blockType}</Typography.Text>
        </Space>
      </Card>
    );
  }

  if (activeDrag.kind === 'palette-section' || activeDrag.kind === 'palette-marketing') {
    return (
      <Card
        size="small"
        style={{
          width: 220,
          borderColor: '#4F46E5',
          borderWidth: 2,
          opacity: 0.95,
          cursor: 'grabbing',
        }}
      >
        <Space size="small">
          <HolderOutlined />
          <LayoutOutlined />
          <Typography.Text strong>
            {activeDrag.label || (activeDrag.kind === 'palette-marketing' ? 'Marketing Block' : 'New Section')}
          </Typography.Text>
        </Space>
      </Card>
    );
  }

  if (activeDrag.kind === 'section') {
    const section = designJson?.sections?.find((s) => s.id === activeDrag.sectionId);
    return (
      <Card
        size="small"
        style={{
          width: 260,
          borderColor: '#4F46E5',
          borderWidth: 2,
          opacity: 0.95,
          cursor: 'grabbing',
        }}
      >
        <Space size="small">
          <HolderOutlined />
          <Tag color="geekblue">Section · {section?.role || 'body'}</Tag>
          <Typography.Text type="secondary">
            {section?.columns?.length || 0} col(s)
          </Typography.Text>
        </Space>
      </Card>
    );
  }

  if (activeDrag.kind === 'column') {
    const section = designJson?.sections?.find((s) => s.id === activeDrag.sectionId);
    const column = section?.columns?.find((c) => c.id === activeDrag.columnId);
    return (
      <Card
        size="small"
        style={{
          width: 200,
          borderColor: '#4F46E5',
          borderWidth: 2,
          opacity: 0.95,
          cursor: 'grabbing',
        }}
      >
        <Space size="small">
          <HolderOutlined />
          <Tag color="geekblue">Column {column?.width || ''}</Tag>
          <Typography.Text type="secondary">
            {column?.blocks?.length || 0} block(s)
          </Typography.Text>
        </Space>
      </Card>
    );
  }

  if (activeDrag.kind === 'block') {
    const section = designJson?.sections?.find((s) => s.id === activeDrag.sectionId);
    const column = section?.columns?.find((c) => c.id === activeDrag.columnId);
    const block = column?.blocks?.find((b) => b.id === activeDrag.blockId);

    return (
      <Card
        size="small"
        styles={{ body: { padding: 0 } }}
        style={{
          width: 300,
          maxWidth: '85vw',
          borderColor: '#4F46E5',
          borderWidth: 2,
          opacity: 0.95,
          cursor: 'grabbing',
        }}
        title={
          <Space size="small">
            <HolderOutlined />
            <Tag color="geekblue">{block?.type || 'block'}</Tag>
          </Space>
        }
      >
        {block ? (
          <BlockPreviewRenderer block={block} globalStyles={designJson?.globalStyles} />
        ) : null}
      </Card>
    );
  }

  return null;
}
