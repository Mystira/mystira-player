// Exact-JPG dev-demo rectangles accepted by Story in Stage #5749. These are not canonical rendition bounds.
// Only existing authored answers are bound; the other printed poster rows have no approved responses.
export const demoHitRects: Record<string, Record<string, [number, number, number, number]>> = {
  spot_table: {
    sweets: [0.25, 0.645, 0.048, 0.075], cookies: [0.299, 0.68, 0.053, 0.05],
    punch: [0.405, 0.6, 0.08, 0.14], lantern: [0.353, 0.625, 0.048, 0.093],
  },
  q1_where: {
    poster: [0.074, 0.19, 0.113, 0.497], cat: [0.438, 0.72, 0.128, 0.252],
    witch: [0.626, 0.44, 0.195, 0.517],
  },
  q1_find: {
    rdoors: [0.417, 0.226, 0.168, 0.103], rpaper: [0.417, 0.342, 0.168, 0.104],
    rplugs: [0.417, 0.455, 0.168, 0.1],
  },
  q1_verify: { slime: [0.237, 0.817, 0.107, 0.177], papers: [0.295, 0.635, 0.081, 0.081] },
  q2_where: {
    cat: [0.341, 0.714, 0.15, 0.267], witch: [0.561, 0.449, 0.223, 0.518],
    ff: [0.903, 0.378, 0.068, 0.236],
  },
  q2_verify: {
    till: [0.695, 0.738, 0.06, 0.103], store: [0.792, 0.289, 0.114, 0.211],
    well: [0.586, 0.046, 0.089, 0.169],
  },
  q3_where: { cat: [0.326, 0.715, 0.142, 0.263], witch: [0.521, 0.403, 0.225, 0.499] },
  q3_find: { ceiling: [0.119, 0.013, 0.763, 0.26], floor: [0.365, 0.704, 0.33, 0.273] },
  q3_verify: {
    ralarm: [0.485, 0.569, 0.18, 0.071], rsmoke: [0.485, 0.645, 0.18, 0.071],
    rhide: [0.485, 0.724, 0.18, 0.058],
  },
  spot_corner: {
    lamp: [0.137, 0.316, 0.112, 0.433], balloons: [0.69, 0.42, 0.12, 0.18],
    chair: [0.69, 0.602, 0.135, 0.303],
  },
};

// Story accepted these answer links but explicitly withheld their picture boxes.
export const semanticOnlyDemoObjects: Record<string, readonly string[]> = {
  q1_verify: ['frog'],
  q3_where: ['room'],
};

// Fail closed if a demo plate pin changes. Box approval applies only to these exact ZIP JPGs.
export const assessmentDemoPlateHashes: Record<string, string> = {
  q1_where: '3527BFBC1DC550101706C243BD101E75DAB1FE6A3DA72C589F02C7055637CB2B',
  q1_find: 'C09BF20A193EE3F4892633436F11E677BB76166C5DD4976F4090699AAA966C1A',
  q1_verify: '39842ED25CFF9B11DB7FD611F613EAD66E33D8142287CD0AA9D82F5233E5492B',
  q2_where: '3B6919F630D19889F805FA9707E935D2EFEF4099D00859984A28159986431E03',
  q2_verify: '240F5B5A9658B135B67409A0845BA5B140DED63921735B790A8C434B9C9A3355',
  q3_where: 'D3123286C26728C025C974F882BEC3CDAAFDB177CA3985CE3D866BAAE5349522',
  q3_find: '53380188F3C385C4D0D4D60F78F9EF1A47F27030A36D01F0F2CE3CA771F95960',
  q3_verify: '0678A6223AD5818EFF1168F7282F43DC1987859237F86A941B37B80BB1452EDD',
};
