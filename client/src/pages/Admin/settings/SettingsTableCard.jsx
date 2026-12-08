import React, { useState, useMemo } from 'react';
import Pagination from '../../../assets/components/Pagination';

/**
 * Reusable Admin Settings Table Card matching the Post Approvals reference UI:
 * - Rounded white card with top title bar + matching count pill
 * - Full-width solid WMSU maroon (#7B0D1E) uppercase header row
 * - Clean white rows with subtle dividers or centered empty state
 * - Footer with "Showing X–Y of Z" and maroon active-page pagination
 */
const SettingsTableCard = ({
  icon = 'fa-solid fa-table-list',
  title,
  countLabel = 'Matching',
  columns = [],
  rows = [],
  renderRow,
  emptyIcon = 'fa-solid fa-check',
  emptyTone = 'emerald', // 'emerald' | 'maroon' | 'slate'
  emptyTitle = 'No Records Found',
  emptySubtitle = 'There are currently no records to display.',
  itemLabel = 'records',
  pageSize = 8,
  headerActions = null,
}) => {
  const [page, setPage] = useState(1);

  const totalRecords = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, safePage, pageSize]);

  const startIdx = totalRecords === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalRecords);

  return (
    <div className="wmsu-ref-table-card">
      {/* Card Header */}
      <div className="wmsu-ref-table-header">
        <div className="wmsu-ref-table-title-group">
          <i className={`${icon} wmsu-ref-table-icon`} aria-hidden="true" />
          <h3>{title}</h3>
        </div>
        <div className="wmsu-ref-table-header-right">
          {headerActions}
          <span className="wmsu-ref-count-pill">
            {totalRecords} {countLabel}
          </span>
        </div>
      </div>

      {/* Table with Full-Width Solid Maroon Header Bar */}
      <div className="wmsu-ref-table-responsive">
        <table className="wmsu-ref-table">
          <thead>
            <tr>
              {columns.map((col, idx) => (
                <th key={col.key || idx} style={col.align ? { textAlign: col.align } : undefined}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="wmsu-ref-empty-cell">
                  <div className="wmsu-ref-empty-state">
                    <div className={`wmsu-ref-empty-badge tone-${emptyTone}`}>
                      <i className={emptyIcon} aria-hidden="true" />
                    </div>
                    <h4>{emptyTitle}</h4>
                    <p>{emptySubtitle}</p>
                  </div>
                </td>
              </tr>
            ) : (
              pagedRows.map((row, idx) => renderRow(row, (safePage - 1) * pageSize + idx))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer with Single Showing X–Y of Z + Pagination */}
      <div className="wmsu-ref-table-footer">
        {totalRecords > 0 ? (
          <div className="wmsu-ref-pagination-full">
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              totalRecords={totalRecords}
              pageSize={pageSize}
              onPageChange={(p) => setPage(p)}
              itemLabel={itemLabel}
            />
          </div>
        ) : (
          <>
            <span className="wmsu-ref-showing-text">
              Showing <strong>0–0</strong> of <strong>0</strong> {itemLabel}
            </span>
            <div className="wmsu-ref-static-pager" aria-hidden="true">
              <button type="button" disabled>&laquo; Previous</button>
              <span className="wmsu-ref-page-num active">1</span>
              <button type="button" disabled>Next &raquo;</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SettingsTableCard;
