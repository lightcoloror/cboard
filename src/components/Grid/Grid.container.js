import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import sizeMe from 'react-sizeme';
import { Responsive as ResponsiveReactGridLayout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';

import './Grid.css';
import { GRID_BREAKPOINTS } from './Grid.constants';

const colsRowsShape = PropTypes.shape({
  lg: PropTypes.number,
  md: PropTypes.number,
  sm: PropTypes.number,
  xs: PropTypes.number,
  xxs: PropTypes.number
});

export class GridContainer extends PureComponent {
  static propTypes = {
    cols: colsRowsShape,
    rows: colsRowsShape,
    breakpoints: colsRowsShape,
    gap: PropTypes.number,
    children: PropTypes.node,
    edit: PropTypes.bool,
    rowSizingHeight: PropTypes.number,
    onLayoutChange: PropTypes.func
  };

  static defaultProps = {
    cols: { lg: 6, md: 6, sm: 5, xs: 4, xxs: 3 },
    rows: { lg: 3, md: 3, sm: 3, xs: 3, xxs: 3 },
    breakpoints: GRID_BREAKPOINTS,
    gap: 10,
    edit: false
  };

  state = {
    dragging: false
  };

  grid = null;

  componentDidMount() {
    if (this.props.isBigScrollBtns) this.configBigScrollBtns();
  }

  configBigScrollBtns() {
    const { breakpoints, size, cols, setIsScroll, rows, children } = this.props;
    const breakPoint = this.getBreakpointFromWidth(breakpoints, size.width);
    const currentLayout = this.generateLayout(cols[breakPoint]);

    const isScroll =
      currentLayout.length / cols[breakPoint] > rows[breakPoint] ? true : false;
    const totalRows = Math.ceil(children.length / cols[breakPoint]);
    setIsScroll(isScroll, totalRows);
  }

  getBreakpointFromWidth(breakpoints, width) {
    const sortBreakpoints = breakpoints => {
      let keys = Object.keys(breakpoints);
      return keys.sort(function(a, b) {
        return breakpoints[a] - breakpoints[b];
      });
    };

    const sorted = sortBreakpoints(breakpoints);
    let matching = sorted[0];
    for (let i = 1, len = sorted.length; i < len; i++) {
      let breakpointName = sorted[i];
      if (width > breakpoints[breakpointName]) matching = breakpointName;
    }
    return matching;
  }

  calcRowHeight() {
    const {
      breakpoints,
      rows: rowsByBreakpoint,
      cols: colsByBreakpoint,
      gap,
      size,
      rowSizingHeight
    } = this.props;
    const width = size && size.width > 0 ? size.width : 0;
    let breakpoint = 'xxs';

    if (width > 0) {
      breakpoint = this.getBreakpointFromWidth(breakpoints, width);
    } else if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const order = ['lg', 'md', 'sm', 'xs', 'xxs'];
      const matched = order.find(
        bp => window.matchMedia(`(min-width: ${breakpoints[bp]}px)`).matches
      );
      if (matched) breakpoint = matched;
    }

    const rows = (rowsByBreakpoint && rowsByBreakpoint[breakpoint]) || 3;
    const padding = gap * (rows - 1);
    const margin = gap * 2;
    const spaceBetween = margin + padding;
    const gridHeight = rowSizingHeight ?? (size ? size.height : 0);
    let rowHeight = (gridHeight - spaceBetween) / rows;

    if (!rowSizingHeight && width > 0) {
      const colCount = (colsByBreakpoint && colsByBreakpoint[breakpoint]) || 3;
      const tileWidth = (width - gap * (colCount + 1)) / colCount;
      if (tileWidth > 0) {
        const minRowHeight = Math.max(80, Math.round(tileWidth / 1.4));
        const maxRowHeight = Math.max(
          minRowHeight,
          Math.round(tileWidth / 0.78)
        );
        rowHeight = Math.min(maxRowHeight, Math.max(minRowHeight, rowHeight));
      }
    }

    return !Number.isFinite(rowHeight) || rowHeight < 80 ? 80 : rowHeight;
  }

  generateLayout(cols) {
    const layout = React.Children.map(this.props.children, (child, index) => {
      return {
        x: index % cols,
        y: Math.floor(index / cols),
        w: 1,
        h: 1,
        i: child.key
      };
    });
    return layout;
  }

  generateLayouts() {
    const { breakpoints, cols } = this.props;
    const layouts = {};
    Object.keys(breakpoints).forEach(bp => {
      layouts[bp] = this.generateLayout(cols[bp]);
    });

    return layouts;
  }

  handleDragStart = (layout, oldItem, newItem, placeholder, event, element) => {
    this.setState({ dragging: true });
  };

  handleDragStop = (layout, oldItem, newItem, placeholder, event, element) => {
    this.setState({ dragging: false });
  };

  render() {
    const {
      size,
      cols,
      gap,
      edit,
      breakpoints,
      children,
      onLayoutChange
    } = this.props;
    return (
      <div className={classNames('Grid', { dragging: this.state.dragging })}>
        <ResponsiveReactGridLayout
          breakpoints={breakpoints}
          cols={cols}
          layouts={this.generateLayouts()}
          width={size.width}
          rowHeight={this.calcRowHeight()}
          containerPadding={[gap, gap]}
          margin={[gap, gap]}
          isDraggable={edit}
          isResizable={false}
          onLayoutChange={onLayoutChange}
          onDragStart={this.handleDragStart}
          onDragStop={this.handleDragStop}
        >
          {children}
        </ResponsiveReactGridLayout>
      </div>
    );
  }
}

export default sizeMe({ monitorHeight: true })(GridContainer);
