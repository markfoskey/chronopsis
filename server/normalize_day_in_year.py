#!/usr/bin/env python3
"""
Script to fix day_in_year values in BritishAndAmericanNovels.csv.
Sets day_in_year to -1 for entries where the date column contains only a year.
"""

import csv
import sys

def is_year_only(date_str):
    """Check if date string is just a 4-digit year."""
    stripped = date_str.strip()
    return stripped.isdigit() and len(stripped) == 4

def fix_csv(input_file, output_file=None):
    """Fix day_in_year values in CSV file."""
    if output_file is None:
        output_file = input_file

    rows = []
    fixed_count = 0

    # Read the CSV
    with open(input_file, 'r', encoding='utf-8') as f:
        reader = csv.reader(f)
        header = next(reader)
        rows.append(header)

        # Find column indices
        day_in_year_idx = 3  # 4th column (0-indexed)
        date_idx = 4  # 5th column (0-indexed)

        for row in reader:
            if len(row) > date_idx:
                date_value = row[date_idx]
                current_day = row[day_in_year_idx]

                # If date is year-only and day_in_year is not already -1
                if is_year_only(date_value) and current_day != '-1':
                    row[day_in_year_idx] = '-1'
                    fixed_count += 1
                    print(f"Fixed: {row[0][:50]:50} | {row[1][:30]:30} | {date_value} | {current_day} -> -1")

            rows.append(row)

    # Write back to CSV
    with open(output_file, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerows(rows)

    print(f"\n✓ Fixed {fixed_count} entries")
    print(f"✓ Output written to: {output_file}")

if __name__ == '__main__':
    input_file = '/Users/Mark/projects/timeline/server/BritishAndAmericanNovels.csv'

    # Optional: create backup first
    if '--backup' in sys.argv:
        import shutil
        backup_file = input_file.replace('.csv', '_backup.csv')
        shutil.copy2(input_file, backup_file)
        print(f"✓ Backup created: {backup_file}\n")

    fix_csv(input_file)
