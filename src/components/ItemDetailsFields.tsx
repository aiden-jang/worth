import { useId, useState } from 'react';
import type { Item } from '../shared/models';
import type { ItemContext } from '../shared/item-context';
import {
  collectionDetailProfile,
  detailField,
  hasProductDetails,
  itemDetailSuggestions,
  setDetailField,
} from '../shared/item-details';

export function ItemTypeField({
  collectionName,
  items,
  optional = false,
  value,
  onChange,
}: {
  collectionName: string;
  items: Item[];
  optional?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <label>
      Type {optional && <span className="optional">optional</span>}
      <input
        aria-label="Type"
        maxLength={60}
        value={value}
        list={id}
        placeholder={typeExample(collectionName)}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={id}>
        {itemDetailSuggestions(items, 'type').map((suggestion) => (
          <option value={suggestion} key={suggestion} />
        ))}
      </datalist>
    </label>
  );
}

export function ItemDetailsFields({
  collectionName = '',
  type,
  context,
  items = [],
  compact = false,
  onChange,
}: {
  collectionName?: string;
  type: string;
  context: ItemContext;
  items?: Item[];
  compact?: boolean;
  onChange: (type: string, context: ItemContext) => void;
}) {
  const id = useId();
  const profile = collectionDetailProfile(collectionName);
  const [expanded, setExpanded] = useState(false);
  const product = profile === 'product' || hasProductDetails(context) || expanded;
  const suggestions = (kind: 'brand' | 'variant') => (
    <datalist id={id + kind}>
      {itemDetailSuggestions(items, kind).map((value) => (
        <option value={value} key={value} />
      ))}
    </datalist>
  );
  const brand = product && (
    <label>
      <span>{compact ? 'Brand or maker' : 'Brand'}</span>
      <input
        aria-label="Brand or maker"
        maxLength={240}
        value={detailField(context, 'brand')?.value ?? ''}
        list={id + 'brand'}
        disabled={context.fields.length >= 12 && !detailField(context, 'brand')}
        onChange={(event) => onChange(type, setDetailField(context, 'brand', event.target.value))}
      />
      {suggestions('brand')}
    </label>
  );
  const otherFields = (
    <>
      {(product || profile === 'general' || context.version) && (
        <label className="item-detail-variant">
          <span>{product ? 'Variant' : 'Version or edition'}</span>
          <input
            aria-label={product ? 'Variant' : 'Version or edition'}
            maxLength={120}
            value={context.version}
            list={id + 'variant'}
            placeholder={product ? 'Flavor, shade or model' : 'e.g. Second edition'}
            onChange={(event) => onChange(type, { ...context, version: event.target.value })}
          />
          {suggestions('variant')}
        </label>
      )}
      {product && (
        <label className="item-detail-size">
          <span>Size</span>
          <input
            aria-label="Size"
            maxLength={240}
            value={detailField(context, 'size')?.value ?? ''}
            placeholder="e.g. 50 ml"
            disabled={context.fields.length >= 12 && !detailField(context, 'size')}
            onChange={(event) => onChange(type, setDetailField(context, 'size', event.target.value))}
          />
        </label>
      )}
      {product &&
        context.fields.length >= 12 &&
        (!detailField(context, 'brand') || !detailField(context, 'size')) && (
          <p className="item-details-hint">
            All 12 custom details are in use. Remove one in More context to add another.
          </p>
        )}
      {profile === 'place' && (
        <label>
          <span>Location</span>
          <input
            aria-label="Location"
            maxLength={120}
            value={context.location}
            placeholder="A place or neighborhood"
            onChange={(event) => onChange(type, { ...context, location: event.target.value })}
          />
        </label>
      )}
      {product && (
        <div className="date-pair item-detail-price">
          <label>
            <span>Price paid</span>
            <input
              aria-label="Price paid"
              type="number"
              inputMode="decimal"
              min="0"
              max="1000000000"
              step="any"
              value={context.purchase.price ?? ''}
              onChange={(event) =>
                onChange(type, {
                  ...context,
                  purchase: {
                    ...context.purchase,
                    price: event.target.value === '' ? null : Number(event.target.value),
                  },
                })
              }
            />
          </label>
          <label>
            <span>Currency</span>
            <input
              aria-label="Currency"
              maxLength={3}
              value={context.purchase.currency}
              placeholder="USD"
              onChange={(event) =>
                onChange(type, {
                  ...context,
                  purchase: { ...context.purchase, currency: event.target.value.toUpperCase() },
                })
              }
            />
          </label>
        </div>
      )}
      {!product && (
        <button type="button" className="item-details-more" onClick={() => setExpanded(true)}>
          Add product details
        </button>
      )}
    </>
  );
  return (
    <fieldset className={'item-detail-fields' + (product ? ' product-item-fields' : '')}>
      <legend className="sr-only">
        {product ? 'Product details (optional)' : 'Item details (optional)'}
      </legend>
      {!compact && (
        <ItemTypeField
          collectionName={collectionName}
          items={items}
          value={type}
          onChange={(value) => onChange(value, context)}
        />
      )}
      {brand}
      {compact && product ? (
        <details className="record-extras item-editor-product-extras" open={expanded || undefined}>
          <summary>Other product details</summary>
          <div className="item-detail-fields product-item-fields">{otherFields}</div>
        </details>
      ) : (
        otherFields
      )}
    </fieldset>
  );
}

function typeExample(name: string) {
  const examples: Record<string, string> = {
    skincare: 'e.g. Moisturizer',
    haircare: 'e.g. Shampoo',
    makeup: 'e.g. Lip tint',
    fragrance: 'e.g. Eau de parfum',
    'food & snacks': 'e.g. Chocolate',
    'clothing & gear': 'e.g. Jacket',
    drinks: 'e.g. Wheat beer',
    cars: 'e.g. Coupe',
    places: 'e.g. Cafe',
    restaurants: 'e.g. Korean BBQ',
    cafes: 'e.g. Coffee shop',
  };
  return examples[name.trim().toLowerCase()] ?? 'e.g. Coffee, book, film';
}
