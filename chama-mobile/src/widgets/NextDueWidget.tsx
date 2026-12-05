import React from 'react';
import { Box, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  paddingAll,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

// Android home-screen widget: next contribution due. Runs in the isolated
// widget runtime — no hooks, no app state; everything arrives via props.

export type NextDueWidgetProps = {
  /** Pre-formatted amount, e.g. "KES 4,000". Empty string = nothing due. */
  amount: string;
  /** Pre-formatted due label, e.g. "Due 12 Dec" or "Overdue". */
  dueLabel: string;
  /** Group/workspace name shown as a caption. */
  groupName: string;
};

const INK = '#0A3F22';
const MUTED_GREEN = '#B7DCC0';
const AMBER = '#9A4A0B';
const AMBER_BG = '#FDEBD3';

const NextDueWidget = (props: NextDueWidgetProps) => {
  'widget';
  const hasDue = Boolean(props.amount);
  return (
    <Box
      modifiers={[
        fillMaxSize(),
        cornerRadius(20),
        background(INK),
        paddingAll(16),
      ]}
    >
      <Column modifiers={[fillMaxWidth()]}>
        <Text
          color={MUTED_GREEN}
          style={{ fontSize: 11, fontWeight: '600', letterSpacing: 1.2 }}
        >
          NEXT DUE · {props.groupName.toUpperCase()}
        </Text>
        <Spacer />
        {hasDue ? (
          <>
            <Text color="#FFFFFF" style={{ fontSize: 26, fontWeight: '800' }}>
              {props.amount}
            </Text>
            <Row modifiers={[fillMaxWidth()]}>
              <Box
                modifiers={[
                  cornerRadius(10),
                  background(AMBER_BG),
                  paddingAll(6),
                ]}
              >
                <Text color={AMBER} style={{ fontSize: 11, fontWeight: '700' }}>
                  {props.dueLabel.toUpperCase()}
                </Text>
              </Box>
            </Row>
          </>
        ) : (
          <Text color="#FFFFFF" style={{ fontSize: 18, fontWeight: '700' }}>
            All caught up
          </Text>
        )}
      </Column>
    </Box>
  );
};

export default createWidget<NextDueWidgetProps>('NextDueWidget', NextDueWidget, {
  amount: '',
  dueLabel: '',
  groupName: 'VeriCircle',
});
